import { describe, it, expect } from 'vitest';
import { AiAttachmentService } from '../modules/ai-strategy/ai-attachment.service';

describe('AI attachment extraction (Sprint 36)', () => {
  const service = new AiAttachmentService();

  it('extracts plain text / markdown / json strategy details', async () => {
    const result = await service.extract({
      buffer: Buffer.from('NIFTY Iron Condor, max loss 25000, expiry weekly', 'utf8'),
      filename: 'strategy-notes.md',
      mimetype: 'text/markdown',
    });
    expect(result.kind).toBe('TEXT');
    expect(result.text).toContain('NIFTY Iron Condor');
    expect(result.charCount).toBe(result.text.length);

    const json = await service.extract({
      buffer: Buffer.from(JSON.stringify({ underlying: 'NIFTY', maxLoss: 25000 }), 'utf8'),
      filename: 'details.json',
      mimetype: 'application/json',
    });
    expect(json.kind).toBe('TEXT');
    expect(json.text).toContain('"underlying"');
  });

  it('rejects unsupported, empty and unreadable text files without inventing content', async () => {
    await expect(
      service.extract({
        buffer: Buffer.from('binary', 'utf8'),
        filename: 'malware.exe',
        mimetype: 'application/octet-stream',
      }),
    ).rejects.toThrow(/AI_ATTACHMENT_UNSUPPORTED/);

    await expect(
      service.extract({
        buffer: Buffer.alloc(0),
        filename: 'empty.txt',
        mimetype: 'text/plain',
      }),
    ).rejects.toThrow(/AI_ATTACHMENT_EMPTY/);

    await expect(
      service.extract({
        buffer: Buffer.from('   \n\t  ', 'utf8'),
        filename: 'blank.txt',
        mimetype: 'text/plain',
      }),
    ).rejects.toThrow(/AI_ATTACHMENT_NO_TEXT/);
  });

  it('caps very large extracted text instead of storing everything', async () => {
    const big = 'NIFTY strategy detail line. '.repeat(2000);
    const result = await service.extract({
      buffer: Buffer.from(big, 'utf8'),
      filename: 'big.txt',
      mimetype: 'text/plain',
    });
    expect(result.kind).toBe('TEXT');
    expect(result.truncated).toBe(true);
    expect(result.text).toMatch(/truncated at 14000 characters/);
    expect(result.charCount).toBeLessThan(14500);
  });
});
