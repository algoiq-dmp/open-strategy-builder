import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

export type IntegrationDocCategory = 'Vega' | 'Lakshmi' | 'Integration';

export interface IntegrationDocEntry {
  key: string;
  category: IntegrationDocCategory;
  title: string;
  relativePath: string;
  fileName: string;
  fileType: string;
  viewable: boolean;
}

export interface IntegrationDocInfo extends IntegrationDocEntry {
  size: number;
  md5: string;
  available: boolean;
  absolutePath: string | null;
}

/**
 * Preserved technical documentation access (read-only).
 *
 * Lists and serves the Vega, Lakshmi and core integration documents that are
 * preserved as repository files (never modified through this API). The allowlist
 * is explicit so this endpoint cannot be used to read arbitrary files.
 */
const DOCUMENTS: IntegrationDocEntry[] = [
  // --- Vega (preserved unchanged; checksummed in the audit manifest) ---
  { key: 'vega-api-reference', category: 'Vega', title: 'Vega / TalkStrategy — API Reference', relativePath: 'API Docs/vega_12082026/TalkStrategy-API-Reference.md', fileName: 'TalkStrategy-API-Reference.md', fileType: 'md', viewable: true },
  { key: 'vega-dashboard-guide', category: 'Vega', title: 'Vega / TalkStrategy — Dashboard Guide', relativePath: 'API Docs/vega_12082026/TalkStrategy-Dashboard-Guide.md', fileName: 'TalkStrategy-Dashboard-Guide.md', fileType: 'md', viewable: true },
  { key: 'vega-postman', category: 'Vega', title: 'Vega / TalkStrategy — Postman Collection', relativePath: 'API Docs/vega_12082026/TalkStrategyAPI.postman_collection.json', fileName: 'TalkStrategyAPI.postman_collection.json', fileType: 'json', viewable: true },
  { key: 'vega-adapter-contract', category: 'Vega', title: 'Vega Typed Adapter Contract', relativePath: 'PROJECT_AUDIT_DOCUMENTATION/strategy-builder-approval-b-2026-12/VEGA_ADAPTER_CONTRACT.md', fileName: 'VEGA_ADAPTER_CONTRACT.md', fileType: 'md', viewable: true },
  { key: 'vega-adapter-openapi', category: 'Vega', title: 'Vega Adapter OpenAPI Specification', relativePath: 'PROJECT_AUDIT_DOCUMENTATION/strategy-builder-approval-b-2026-12/VEGA_ADAPTER_OPENAPI.yaml', fileName: 'VEGA_ADAPTER_OPENAPI.yaml', fileType: 'yaml', viewable: true },
  { key: 'vega-adapter-events-schema', category: 'Vega', title: 'Vega Adapter Events JSON Schema', relativePath: 'PROJECT_AUDIT_DOCUMENTATION/strategy-builder-approval-b-2026-12/VEGA_ADAPTER_EVENTS.schema.json', fileName: 'VEGA_ADAPTER_EVENTS.schema.json', fileType: 'json', viewable: true },
  { key: 'vega-adapter-conformance', category: 'Vega', title: 'Vega Adapter Conformance Matrix', relativePath: 'PROJECT_AUDIT_DOCUMENTATION/strategy-builder-approval-b-2026-12/VEGA_ADAPTER_CONFORMANCE.csv', fileName: 'VEGA_ADAPTER_CONFORMANCE.csv', fileType: 'csv', viewable: true },
  { key: 'vega-technical-audit', category: 'Vega', title: 'Vega Technical Audit', relativePath: 'PROJECT_AUDIT_DOCUMENTATION/strategy-builder-approval-b-2026-12/VEGA_TECHNICAL_AUDIT.md', fileName: 'VEGA_TECHNICAL_AUDIT.md', fileType: 'md', viewable: true },
  { key: 'vega-engine-hardening', category: 'Vega', title: 'Phase 8 — Vega Engine Hardening Report', relativePath: 'docs/unified-platform/14_PHASE8_VEGA_ENGINE_HARDENING_REPORT.md', fileName: '14_PHASE8_VEGA_ENGINE_HARDENING_REPORT.md', fileType: 'md', viewable: true },
  { key: 'vega-paper-sandbox-evidence', category: 'Vega', title: 'Vega Paper Sandbox Evidence', relativePath: 'docs/historical-failure-intelligence/staging/vega-paper-sandbox-evidence.json', fileName: 'vega-paper-sandbox-evidence.json', fileType: 'json', viewable: true },
  { key: 'vega-paper-sandbox-script', category: 'Vega', title: 'Vega Paper Sandbox Verification Script', relativePath: 'docs/historical-failure-intelligence/scripts/verify-vega-paper-sandbox.cjs', fileName: 'verify-vega-paper-sandbox.cjs', fileType: 'cjs', viewable: true },

  // --- Lakshmi (approved connection; preserved) ---
  { key: 'lakshmi-api-spec-md', category: 'Lakshmi', title: 'Lakshmi Algo WebSocket API — Specification (Markdown)', relativePath: 'API Docs/Lakshmi_Algo_WebSocket_API_International_Standard_v1.0.md', fileName: 'Lakshmi_Algo_WebSocket_API_International_Standard_v1.0.md', fileType: 'md', viewable: true },
  { key: 'lakshmi-api-spec-pdf', category: 'Lakshmi', title: 'Lakshmi Algo WebSocket API — Specification (PDF)', relativePath: 'API Docs/Lakshmi_Algo_WebSocket_API_International_Standard_v1.0.pdf', fileName: 'Lakshmi_Algo_WebSocket_API_International_Standard_v1.0.pdf', fileType: 'pdf', viewable: false },
  { key: 'lakshmi-connector-guide', category: 'Lakshmi', title: 'Strategy Factory — Lakshmi Live Connector Guide', relativePath: 'docs/LIVE_WEBSOCKET_CONNECTOR_2026-12-17.md', fileName: 'LIVE_WEBSOCKET_CONNECTOR_2026-12-17.md', fileType: 'md', viewable: true },

  // --- Integration & architecture documentation ---
  { key: 'kuber-alpha-integration-contract', category: 'Integration', title: 'Kuber Alpha Integration Contract', relativePath: 'docs/strategy-factory-architecture-audit/STRATEGY_FACTORY_KUBER_ALPHA_INTEGRATION_CONTRACT.md', fileName: 'STRATEGY_FACTORY_KUBER_ALPHA_INTEGRATION_CONTRACT.md', fileType: 'md', viewable: true },
  { key: 'master-risk-governance', category: 'Integration', title: 'Master Risk Governance Contract', relativePath: 'docs/master-risk-governance/README.md', fileName: 'README.md', fileType: 'md', viewable: true },
  { key: 'canonical-strategy-schema', category: 'Integration', title: 'Canonical Strategy Definition Schema', relativePath: 'docs/integration-phase1/canonical-strategy.schema.json', fileName: 'canonical-strategy.schema.json', fileType: 'json', viewable: true },
  { key: 'strategy-import-openapi', category: 'Integration', title: 'Strategy Import OpenAPI', relativePath: 'docs/integration-phase1/strategy-import.openapi.yaml', fileName: 'strategy-import.openapi.yaml', fileType: 'yaml', viewable: true },
  { key: 'engine-api-contracts', category: 'Integration', title: 'Engine API Contracts', relativePath: 'docs/ENGINE_API_CONTRACTS.md', fileName: 'ENGINE_API_CONTRACTS.md', fileType: 'md', viewable: true },
  { key: 'master-architecture', category: 'Integration', title: 'Strategy Factory Master Architecture', relativePath: 'docs/STRATEGY_FACTORY_MASTER_ARCHITECTURE.md', fileName: 'STRATEGY_FACTORY_MASTER_ARCHITECTURE.md', fileType: 'md', viewable: true },
];

@Injectable()
export class IntegrationDocsService {
  private readonly logger = new Logger(IntegrationDocsService.name);
  private readonly metadataCache = new Map<string, { mtimeMs: number; size: number; md5: string }>();
  private readonly contentCache = new Map<string, { mtimeMs: number; size: number; md5: string; content: string }>();

  private resolveRepoRoot(): string {
    const candidates = [
      process.cwd(),
      path.resolve(process.cwd(), '..'),
      path.resolve(process.cwd(), '..', '..'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(path.join(candidate, 'API Docs'))) return candidate;
    }
    // Fallback: backend/ working directory convention.
    return path.resolve(process.cwd(), '..');
  }

  private absolutePath(entry: IntegrationDocEntry): string {
    return path.join(this.resolveRepoRoot(), ...entry.relativePath.split('/'));
  }

  private md5(file: string): string {
    return createHash('md5').update(fs.readFileSync(file)).digest('hex');
  }

  /** mtime/size-aware metadata cache: only re-hash a document when the file changes. */
  private metadataFor(entry: IntegrationDocEntry, absolute: string): { available: boolean; size: number; md5: string } {
    try {
      const stat = fs.statSync(absolute);
      if (!stat.isFile()) return { available: false, size: 0, md5: '' };
      const cached = this.metadataCache.get(entry.key);
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
        return { available: true, size: cached.size, md5: cached.md5 };
      }
      const md5 = this.md5(absolute);
      this.metadataCache.set(entry.key, { mtimeMs: stat.mtimeMs, size: stat.size, md5 });
      return { available: true, size: stat.size, md5 };
    } catch {
      this.metadataCache.delete(entry.key);
      return { available: false, size: 0, md5: '' };
    }
  }

  list(): { generatedAtUtc: string; documents: IntegrationDocInfo[] } {
    const documents = DOCUMENTS.map((entry) => {
      const absolute = this.absolutePath(entry);
      const meta = this.metadataFor(entry, absolute);
      return {
        ...entry,
        size: meta.size,
        md5: meta.md5,
        available: meta.available,
        absolutePath: null,
      };
    });
    return { generatedAtUtc: new Date().toISOString(), documents };
  }

  private findOrThrow(key: string): IntegrationDocEntry {
    const entry = DOCUMENTS.find((d) => d.key === key);
    if (!entry) throw new NotFoundException({ code: 'INTEGRATION_DOC_NOT_FOUND', message: `Unknown document "${key}"` });
    return entry;
  }

  getForDownload(key: string): { entry: IntegrationDocEntry; absolutePath: string } {
    const entry = this.findOrThrow(key);
    const absolutePath = this.absolutePath(entry);
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
      throw new NotFoundException({ code: 'INTEGRATION_DOC_UNAVAILABLE', message: `Document file is not present: ${entry.relativePath}` });
    }
    return { entry, absolutePath };
  }

  getContent(key: string): {
    key: string;
    category: IntegrationDocCategory;
    title: string;
    relativePath: string;
    fileType: string;
    size: number;
    md5: string;
    content: string;
  } {
    const { entry, absolutePath } = this.getForDownload(key);
    if (!entry.viewable) {
      throw new NotFoundException({ code: 'INTEGRATION_DOC_BINARY', message: 'This document is binary; use the download endpoint.' });
    }
    const stat = fs.statSync(absolutePath);
    const cached = this.contentCache.get(entry.key);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      return {
        key: entry.key,
        category: entry.category,
        title: entry.title,
        relativePath: entry.relativePath,
        fileType: entry.fileType,
        size: cached.size,
        md5: cached.md5,
        content: cached.content,
      };
    }
    const buffer = fs.readFileSync(absolutePath);
    const md5 = createHash('md5').update(buffer).digest('hex');
    const text = buffer.toString('utf8');
    this.contentCache.set(entry.key, { mtimeMs: stat.mtimeMs, size: stat.size, md5, content: text });
    this.metadataCache.set(entry.key, { mtimeMs: stat.mtimeMs, size: stat.size, md5 });
    return {
      key: entry.key,
      category: entry.category,
      title: entry.title,
      relativePath: entry.relativePath,
      fileType: entry.fileType,
      size: stat.size,
      md5,
      content: text,
    };
  }
}
