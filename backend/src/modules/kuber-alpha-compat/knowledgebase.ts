import * as fs from 'fs';
import * as path from 'path';

/**
 * Historical Failure Intelligence — knowledgebase loader.
 *
 * The machine-readable error knowledgebase lives in the documentation folder
 * (docs/historical-failure-intelligence/kuber-alpha-error-knowledgebase.json)
 * and is shared by Strategy Factory, the compatibility simulator and the
 * deployment dashboard. This module validates its shape so broken/partial
 * knowledge cannot silently weaken certification.
 */

export type FailureSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export type FailureResolutionStatus =
  | 'FIXED_VERIFIED'
  | 'FIXED_CODE_TESTED'
  | 'PARTIAL'
  | 'OPEN'
  | 'MITIGATED'
  | 'BLOCKED_EXTERNAL';

export interface FailureKnowledgeEntry {
  id: string;
  title: string;
  category: string;
  severity: FailureSeverity;
  strategyId: string;
  strategyVersion: string;
  observedAt: string;
  errorMessage: string;
  rootCause: string;
  affectedComponent: string;
  apiOrEngine: string;
  originalIssue: string;
  correctiveAction: string;
  resolutionStatus: FailureResolutionStatus;
  verifiedResolution: string;
  regressionTest: string;
  preventionRule: string;
  preventionCheck: string | null;
  recurring: boolean;
  evidence: string[];
  sourceRefs: string[];
}

export interface FailureKnowledgebase {
  name: string;
  version: string;
  generatedAt: string;
  auditScope: string;
  method: string;
  summary: {
    totalErrors: number;
    bySeverity: Record<string, number>;
    byStatus: Record<string, number>;
    recurringErrors: number;
    openHighOrCritical: string[];
  };
  categories: string[];
  preventiveChecks: string[];
  entries: FailureKnowledgeEntry[];
}

const REQUIRED_ENTRY_FIELDS: (keyof FailureKnowledgeEntry)[] = [
  'id', 'title', 'category', 'severity', 'strategyId', 'strategyVersion', 'observedAt',
  'errorMessage', 'rootCause', 'affectedComponent', 'apiOrEngine', 'originalIssue',
  'correctiveAction', 'resolutionStatus', 'verifiedResolution', 'regressionTest',
  'preventionRule', 'preventionCheck', 'recurring', 'evidence', 'sourceRefs',
];

const SEVERITIES = new Set(['Critical', 'High', 'Medium', 'Low']);
const STATUSES = new Set(['FIXED_VERIFIED', 'FIXED_CODE_TESTED', 'PARTIAL', 'OPEN', 'MITIGATED', 'BLOCKED_EXTERNAL']);

export function resolveKnowledgebasePath(explicitPath?: string | null): string {
  const candidates: string[] = [];
  if (explicitPath) candidates.push(explicitPath);
  if (process.env.KUBER_ALPHA_FAILURE_KB) candidates.push(process.env.KUBER_ALPHA_FAILURE_KB);
  const rel = path.join('docs', 'historical-failure-intelligence', 'kuber-alpha-error-knowledgebase.json');
  candidates.push(
    path.resolve(process.cwd(), rel),
    path.resolve(process.cwd(), '..', rel),
    path.resolve(process.cwd(), '..', '..', rel),
    path.resolve(__dirname, '..', '..', '..', '..', '..', rel),
    path.resolve(__dirname, '..', '..', '..', '..', rel),
  );
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `KUBER_ALPHA_FAILURE_KNOWLEDGEBASE not found. Looked in: ${candidates.join(' | ')}. ` +
    'Set KUBER_ALPHA_FAILURE_KB or run docs/historical-failure-intelligence/scripts/build-knowledgebase.cjs.',
  );
}

export function validateKnowledgebase(kb: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!kb || typeof kb !== 'object') return { valid: false, errors: ['Knowledgebase must be an object'] };
  const record = kb as Record<string, any>;
  if (record.name !== 'KUBER_ALPHA_FAILURE_KNOWLEDGEBASE') errors.push('name must be KUBER_ALPHA_FAILURE_KNOWLEDGEBASE');
  if (!Array.isArray(record.entries) || record.entries.length === 0) {
    errors.push('entries must be a non-empty array');
    return { valid: false, errors };
  }
  const ids = new Set<string>();
  record.entries.forEach((entry: any, index: number) => {
    const prefix = `entries[${index}]`;
    for (const field of REQUIRED_ENTRY_FIELDS) {
      if (!(field in (entry ?? {}))) errors.push(`${prefix}.${field} is missing`);
    }
    if (!entry || typeof entry !== 'object') return;
    if (typeof entry.id !== 'string' || !/^KA-ERR-\d{3}$/.test(entry.id)) {
      errors.push(`${prefix}.id must match KA-ERR-NNN`);
    } else if (ids.has(entry.id)) {
      errors.push(`duplicate error id ${entry.id}`);
    } else {
      ids.add(entry.id);
    }
    if (!SEVERITIES.has(entry.severity)) errors.push(`${prefix}.severity invalid: ${entry.severity}`);
    if (!STATUSES.has(entry.resolutionStatus)) errors.push(`${prefix}.resolutionStatus invalid: ${entry.resolutionStatus}`);
    if (!Array.isArray(entry.evidence)) errors.push(`${prefix}.evidence must be an array`);
    if (!Array.isArray(entry.sourceRefs)) errors.push(`${prefix}.sourceRefs must be an array`);
    if (typeof entry.preventionRule !== 'string' || entry.preventionRule.trim().length < 10) {
      errors.push(`${prefix}.preventionRule must describe a concrete preventive rule`);
    }
  });
  return { valid: errors.length === 0, errors };
}

export function loadFailureKnowledgebase(explicitPath?: string | null): FailureKnowledgebase {
  const file = resolveKnowledgebasePath(explicitPath);
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  const validation = validateKnowledgebase(parsed);
  if (!validation.valid) {
    throw new Error(`Invalid KUBER_ALPHA_FAILURE_KNOWLEDGEBASE (${file}): ${validation.errors.join('; ')}`);
  }
  return parsed as FailureKnowledgebase;
}

/** Guard against corrupted/mojibake text and invisible control characters in strategy content. */
export function findTextQualityIssues(value: unknown, pathPrefix = 'envelope'): { path: string; issue: string; value: string }[] {
  const issues: { path: string; issue: string; value: string }[] = [];
  const mojibake = /(Ã.|Â.|â€|ðŸ|ï¿½|\uFFFD)/;
  const control = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;
  const visit = (node: unknown, currentPath: string) => {
    if (typeof node === 'string') {
      if (mojibake.test(node)) issues.push({ path: currentPath, issue: 'MOJIBAKE_TEXT', value: node.slice(0, 80) });
      if (control.test(node)) issues.push({ path: currentPath, issue: 'CONTROL_CHARACTER', value: node.slice(0, 80) });
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item, index) => visit(item, `${currentPath}[${index}]`));
      return;
    }
    if (node && typeof node === 'object') {
      for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
        if (mojibake.test(key) || control.test(key)) {
          issues.push({ path: `${currentPath}.${key}`, issue: 'INVALID_KEY_TEXT', value: key.slice(0, 80) });
        }
        visit(child, `${currentPath}.${key}`);
      }
    }
  };
  visit(value, pathPrefix);
  return issues;
}
