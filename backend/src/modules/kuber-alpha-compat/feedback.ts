import * as fs from 'fs';
import * as path from 'path';
import {
  FailureKnowledgeEntry,
  FailureResolutionStatus,
  FailureSeverity,
  loadFailureKnowledgebase,
  resolveKnowledgebasePath,
  validateKnowledgebase,
} from './knowledgebase';

/**
 * Phase 5 — Learn from every new failure (continuous feedback loop).
 *
 * Every new Kuber Alpha strategy failure must be captured with complete
 * context, assigned a unique error id, classified, and given a prevention rule
 * + regression test stub. A failure cannot be marked FIXED_* without an actual
 * verification statement and a regression test reference.
 */

export interface FailureCaptureInput {
  title: string;
  category: string;
  severity: FailureSeverity;
  strategyId?: string;
  strategyVersion?: string;
  errorMessage: string;
  rootCause: string;
  affectedComponent: string;
  apiOrEngine: string;
  originalIssue: string;
  correctiveAction: string;
  resolutionStatus?: FailureResolutionStatus;
  verifiedResolution?: string;
  regressionTest?: string;
  preventionRule: string;
  preventionCheck?: string | null;
  recurring?: boolean;
  evidence?: string[];
  sourceRefs?: string[];
  observedAt?: string;
}

export interface FailureCaptureResult {
  entry: FailureKnowledgeEntry;
  kbPath: string;
  totalErrors: number;
  regressionTestStub: string;
}

export function buildRegressionTestStub(entry: Pick<FailureKnowledgeEntry, 'id' | 'title' | 'preventionRule' | 'preventionCheck'>): string {
  const safeName = entry.id.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return [
    `// Regression test stub for ${entry.id}: ${entry.title}`,
    `// Prevention rule: ${entry.preventionRule}`,
    ...(entry.preventionCheck ? [`// Check id: ${entry.preventionCheck}`] : []),
    `describe('${entry.id} regression', () => {`,
    `  it.todo('reproduces the historical failure and proves the preventive rule blocks it');`,
    `});`,
    '',
  ].join('\n');
}

export function captureFailure(
  input: FailureCaptureInput,
  options: { kbPath?: string; now?: Date } = {},
): FailureCaptureResult {
  const kbPath = options.kbPath ?? resolveKnowledgebasePath();
  const kb = loadFailureKnowledgebase(kbPath);

  for (const field of ['title', 'category', 'errorMessage', 'rootCause', 'affectedComponent', 'apiOrEngine', 'originalIssue', 'correctiveAction', 'preventionRule'] as const) {
    if (typeof input[field] !== 'string' || !input[field].trim()) {
      throw new Error(`captureFailure: ${field} is required`);
    }
  }
  const status: FailureResolutionStatus = input.resolutionStatus ?? 'OPEN';
  if (status.startsWith('FIXED') || status === 'MITIGATED') {
    if (!input.verifiedResolution || !input.verifiedResolution.trim()) {
      throw new Error(`captureFailure: resolutionStatus ${status} requires verifiedResolution evidence`);
    }
    if (!input.regressionTest || !input.regressionTest.trim()) {
      throw new Error(`captureFailure: resolutionStatus ${status} requires a regressionTest reference`);
    }
  }

  const maxId = kb.entries.reduce((max, entry) => {
    const n = Number(entry.id.replace(/^KA-ERR-/, ''));
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  const nextId = `KA-ERR-${String(maxId + 1).padStart(3, '0')}`;
  const entry: FailureKnowledgeEntry = {
    id: nextId,
    title: input.title.trim(),
    category: input.category.trim().toUpperCase(),
    severity: input.severity,
    strategyId: input.strategyId?.trim() || 'SYSTEM_WIDE',
    strategyVersion: input.strategyVersion?.trim() || 'n/a',
    observedAt: input.observedAt ?? (options.now ?? new Date()).toISOString().slice(0, 10),
    errorMessage: input.errorMessage.trim(),
    rootCause: input.rootCause.trim(),
    affectedComponent: input.affectedComponent.trim(),
    apiOrEngine: input.apiOrEngine.trim(),
    originalIssue: input.originalIssue.trim(),
    correctiveAction: input.correctiveAction.trim(),
    resolutionStatus: status,
    verifiedResolution: input.verifiedResolution?.trim() || 'Not resolved yet — no verified fix evidence recorded.',
    regressionTest: input.regressionTest?.trim() || `TODO: add regression test (stub generated for ${nextId}).`,
    preventionRule: input.preventionRule.trim(),
    preventionCheck: input.preventionCheck ?? null,
    recurring: Boolean(input.recurring),
    evidence: input.evidence ?? [],
    sourceRefs: input.sourceRefs ?? [],
  };

  kb.entries.push(entry);
  kb.summary = recomputeSummary(kb.entries);
  kb.categories = [...new Set(kb.entries.map((e) => e.category))].sort();
  kb.preventiveChecks = [...new Set(kb.entries.map((e) => e.preventionCheck).filter((x): x is string => Boolean(x)))].sort();
  kb.generatedAt = (options.now ?? new Date()).toISOString();

  const validation = validateKnowledgebase(kb);
  if (!validation.valid) {
    throw new Error(`captureFailure: updated knowledgebase invalid: ${validation.errors.join('; ')}`);
  }
  fs.mkdirSync(path.dirname(kbPath), { recursive: true });
  fs.writeFileSync(kbPath, JSON.stringify(kb, null, 2) + '\n', 'utf8');
  return {
    entry,
    kbPath,
    totalErrors: kb.entries.length,
    regressionTestStub: buildRegressionTestStub(entry),
  };
}

function recomputeSummary(entries: FailureKnowledgeEntry[]) {
  const bySeverity: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  for (const e of entries) {
    bySeverity[e.severity] = (bySeverity[e.severity] || 0) + 1;
    byStatus[e.resolutionStatus] = (byStatus[e.resolutionStatus] || 0) + 1;
  }
  const openHighOrCritical = entries
    .filter((e) => (e.severity === 'Critical' || e.severity === 'High') && !['FIXED_VERIFIED', 'FIXED_CODE_TESTED', 'MITIGATED'].includes(e.resolutionStatus))
    .map((e) => e.id);
  return {
    totalErrors: entries.length,
    bySeverity,
    byStatus,
    recurringErrors: entries.filter((e) => e.recurring).length,
    openHighOrCritical,
  };
}
