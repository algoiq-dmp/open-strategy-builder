import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PDFParse } from 'pdf-parse';
import * as mammoth from 'mammoth';
import { createWorker } from 'tesseract.js';

/**
 * Sprint 36 — AI builder attachment extraction.
 *
 * Accepts the strategy details a user attaches to a conversation:
 *  - text-like files (.txt .md .csv .json .yaml .yml .xml .log .tsv)
 *  - PDF (.pdf) via pdf-parse
 *  - Word (.docx) via mammoth
 *  - images (.png .jpg .jpeg .webp .bmp .tif .tiff) via tesseract.js OCR
 *
 * Extracted text is trimmed/capped and handled as user-provided details; the
 * LLM still has to ask any missing mandatory fields before building a strategy.
 * Nothing is invented when extraction yields no readable text.
 */

export interface ExtractedAttachment {
  kind: 'TEXT' | 'PDF' | 'DOCX' | 'IMAGE';
  text: string;
  charCount: number;
  truncated: boolean;
}

export interface AttachmentFileInput {
  buffer: Buffer;
  filename: string;
  mimetype?: string;
}

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_EXTRACTED_CHARS = 14_000;

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'yaml',
  'yml',
  'xml',
  'log',
  'rst',
]);
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tif', 'tiff']);
const TEXT_MIME_PREFIXES = ['text/'];
const EXTRA_TEXT_MIMES = new Set([
  'application/json',
  'application/xml',
  'application/x-yaml',
  'application/yaml',
]);

function extensionOf(filename: string): string {
  const trimmed = (filename ?? '').trim().toLowerCase();
  const index = trimmed.lastIndexOf('.');
  return index >= 0 ? trimmed.slice(index + 1) : '';
}

function cleanExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // Keep newlines/tabs, drop other control characters.
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

@Injectable()
export class AiAttachmentService {
  private readonly logger = new Logger(AiAttachmentService.name);

  async extract(input: AttachmentFileInput): Promise<ExtractedAttachment> {
    const filename = (input.filename ?? '').trim();
    if (!filename) throw new BadRequestException('filename is required');
    if (!input.buffer || input.buffer.length === 0) {
      throw new BadRequestException('AI_ATTACHMENT_EMPTY: the uploaded file is empty');
    }
    if (input.buffer.length > MAX_FILE_BYTES) {
      throw new BadRequestException(
        `AI_ATTACHMENT_TOO_LARGE: maximum file size is ${Math.round(MAX_FILE_BYTES / (1024 * 1024))} MB`,
      );
    }

    const ext = extensionOf(filename);
    const mime = (input.mimetype ?? '').toLowerCase();

    let kind: ExtractedAttachment['kind'];
    let raw: string;

    if (ext === 'pdf' || mime === 'application/pdf') {
      kind = 'PDF';
      raw = await this.extractPdf(input.buffer);
    } else if (
      ext === 'docx' ||
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      kind = 'DOCX';
      raw = await this.extractDocx(input.buffer);
    } else if (IMAGE_EXTENSIONS.has(ext) || mime.startsWith('image/')) {
      kind = 'IMAGE';
      raw = await this.extractImageText(input.buffer, filename);
    } else if (
      TEXT_EXTENSIONS.has(ext) ||
      TEXT_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix)) ||
      EXTRA_TEXT_MIMES.has(mime)
    ) {
      kind = 'TEXT';
      raw = input.buffer.toString('utf8');
    } else {
      throw new BadRequestException(
        `AI_ATTACHMENT_UNSUPPORTED: .${ext || 'unknown'} is not supported. Supported: text/markdown/csv/json/yaml, PDF, DOCX and images (PNG/JPG/WEBP/BMP/TIFF).`,
      );
    }

    const cleaned = cleanExtractedText(raw);
    if (cleaned.replace(/\s+/g, ' ').length < 2) {
      throw new BadRequestException(
        kind === 'IMAGE'
          ? 'AI_ATTACHMENT_NO_TEXT: no readable text was found in this image. Upload a clearer image or type the strategy details.'
          : 'AI_ATTACHMENT_NO_TEXT: no readable text could be extracted from this file.',
      );
    }
    const truncated = cleaned.length > MAX_EXTRACTED_CHARS;
    const text = truncated
      ? `${cleaned.slice(0, MAX_EXTRACTED_CHARS)}\n[Attachment text truncated at ${MAX_EXTRACTED_CHARS} characters]`
      : cleaned;
    return { kind, text, charCount: text.length, truncated };
  }

  private async extractPdf(buffer: Buffer): Promise<string> {
    try {
      const parser = new PDFParse({ data: buffer });
      const result: any = await parser.getText();
      if (typeof parser.destroy === 'function') await parser.destroy().catch(() => undefined);
      const text = typeof result === 'string' ? result : result?.text ?? '';
      return String(text);
    } catch (error) {
      this.logger.warn(
        `PDF extraction failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new BadRequestException(
        'AI_ATTACHMENT_PARSE_FAILED: could not read text from this PDF (it may be scanned/image-only). Upload a text file or paste the details.',
      );
    }
  }

  private async extractDocx(buffer: Buffer): Promise<string> {
    try {
      const result = await mammoth.extractRawText({ buffer });
      return result.value ?? '';
    } catch (error) {
      this.logger.warn(
        `DOCX extraction failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new BadRequestException('AI_ATTACHMENT_PARSE_FAILED: could not read text from this DOCX file.');
    }
  }

  private async extractImageText(buffer: Buffer, filename: string): Promise<string> {
    let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
    try {
      worker = await createWorker('eng');
      const result = await worker.recognize(buffer);
      return result?.data?.text ?? '';
    } catch (error) {
      this.logger.warn(
        `Image OCR failed for ${filename}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new BadRequestException(
        'AI_ATTACHMENT_OCR_FAILED: OCR could not read this image. Upload a clearer image or type the strategy details.',
      );
    } finally {
      if (worker) {
        await worker.terminate().catch(() => undefined);
      }
    }
  }
}
