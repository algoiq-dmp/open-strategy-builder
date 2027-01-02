import { BadRequestException } from '@nestjs/common';

/**
 * Sprint 22 — Part 3.3 reusable rule template + Part 12 risk limits.
 *
 * `riskConfig` is stored as one JSON document (the prompt's "configure once"
 * rule set). This module is the only place that knows its shape, so the manual,
 * external and AI modes cannot drift into three different risk vocabularies.
 */

export interface RiskLimits {
  maxLots: number | null;
  maxQuantityPerLeg: number | null;
  maxCapital: number | null;
  maxDailyLoss: number | null;
  maxOpenPositions: number | null;
  quantityMultiplier: number | null;
  allowedInstruments: string[] | null;
}

export interface RiskConfigValidation {
  ok: boolean;
  errors: string[];
}

/**
 * Sprint 30 — explicit template execution policy (lives inside `riskConfig`,
 * no schema change). It only fills execution fields the provider signal left
 * empty; anything the provider supplied always wins. A LIMIT default still
 * requires a provider limit price — none is invented.
 */
export type ExecutionDefaultOrderType = 'MARKET' | 'LIMIT';

export type TemplateExecutionTransport = 'VEGA_TALKSTRATEGY' | 'KUBER_ALPHA';

export interface ExecutionPolicy {
  defaultOrderType: ExecutionDefaultOrderType | null;
  /** Per-leg bracket defaults; null = not configured (handoff sends 0 where unsupported). */
  stopLoss: number | null;
  target: number | null;
  /** Per-template transport override (effective in deployment ROUTED mode). */
  transport: TemplateExecutionTransport | null;
}

export function normalizeOrderType(value: unknown): ExecutionDefaultOrderType | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return normalized === 'MARKET' || normalized === 'LIMIT' ? normalized : null;
}

export function normalizeTransport(value: unknown): TemplateExecutionTransport | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  if (normalized === 'VEGA' || normalized === 'VEGA_TALKSTRATEGY') return 'VEGA_TALKSTRATEGY';
  if (normalized === 'KA' || normalized === 'KUBER_ALPHA' || normalized === 'KUBERALPHA') {
    return 'KUBER_ALPHA';
  }
  return null;
}

function positiveOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

export function readExecutionPolicy(riskConfig: unknown): ExecutionPolicy {
  if (!isPlainObject(riskConfig) || !isPlainObject(riskConfig.executionPolicy)) {
    return { defaultOrderType: null, stopLoss: null, target: null, transport: null };
  }
  const policy = riskConfig.executionPolicy;
  return {
    defaultOrderType: normalizeOrderType(policy.defaultOrderType),
    stopLoss: positiveOrNull(policy.stopLoss),
    target: positiveOrNull(policy.target),
    transport: normalizeTransport(policy.transport),
  };
}

/** Applies template defaults only where the provider/leg omitted the value. */
export function applyExecutionPolicyToLegs<
  T extends { orderType?: string | null; stopLoss?: unknown; target?: unknown },
>(legs: T[], policy: ExecutionPolicy): T[] {
  if (!policy.defaultOrderType && policy.stopLoss === null && policy.target === null) return legs;
  return legs.map((leg) => {
    const supplied = typeof leg.orderType === 'string' ? leg.orderType.trim() : '';
    const next: T = { ...leg };
    if (!supplied && policy.defaultOrderType) {
      (next as T & { orderType?: string | null }).orderType = policy.defaultOrderType;
    }
    if (
      policy.stopLoss !== null &&
      (leg.stopLoss === null || leg.stopLoss === undefined || leg.stopLoss === '')
    ) {
      (next as T & { stopLoss?: number | string | null }).stopLoss = policy.stopLoss;
    }
    if (
      policy.target !== null &&
      (leg.target === null || leg.target === undefined || leg.target === '')
    ) {
      (next as T & { target?: number | string | null }).target = policy.target;
    }
    return next;
  });
}

const POSITIVE_NUMBERS = [
  'overallStopLoss',
  'overallTarget',
  'legStopLoss',
  'legTarget',
  'trailingStopLoss',
  'maxDailyLoss',
  'maxCapital',
  'maxLots',
  'maxQuantityPerLeg',
] as const;

const POSITIVE_INTEGERS = ['maxOpenPositions'] as const;

const OPTIONAL_NUMBERS = ['quantityMultiplier', 'capitalAllocation'] as const;

/** At least one of these must be present: a template with no risk control is unlimited risk. */
const REQUIRED_CONTROLS = ['overallStopLoss', 'overallTarget', 'maxDailyLoss', 'maxCapital'] as const;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Validates a rule template's risk configuration.
 *
 * The check is deliberately strict about numbers: a negative or non-numeric stop
 * loss is how a "safe" template silently becomes an unlimited-risk one.
 */
export function validateRiskConfig(riskConfig: unknown): RiskConfigValidation {
  const errors: string[] = [];

  if (!isPlainObject(riskConfig)) {
    return { ok: false, errors: ['riskConfig must be a JSON object'] };
  }

  for (const field of POSITIVE_NUMBERS) {
    const value = riskConfig[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      errors.push(`${field} must be a positive number`);
    }
  }

  for (const field of POSITIVE_INTEGERS) {
    const value = riskConfig[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
      errors.push(`${field} must be a positive integer`);
    }
  }

  for (const field of OPTIONAL_NUMBERS) {
    const value = riskConfig[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      errors.push(`${field} must be a non-negative number`);
    }
  }

  const instruments = riskConfig.allowedInstruments;
  if (instruments !== undefined && instruments !== null) {
    if (!Array.isArray(instruments) || instruments.some((item) => typeof item !== 'string')) {
      errors.push('allowedInstruments must be an array of instrument symbols');
    }
  }

  if (typeof riskConfig.instanceIdPrefix === 'string' && riskConfig.instanceIdPrefix.length > 6) {
    errors.push('instanceIdPrefix must be at most 6 characters');
  }

  const executionPolicy = riskConfig.executionPolicy;
  if (executionPolicy !== undefined && executionPolicy !== null) {
    if (!isPlainObject(executionPolicy)) {
      errors.push('executionPolicy must be a JSON object');
    } else {
      const allowedPolicyKeys = new Set([
        'defaultOrderType',
        'stopLoss',
        'target',
        'transport',
      ]);
      const unknownKeys = Object.keys(executionPolicy).filter((key) => !allowedPolicyKeys.has(key));
      if (unknownKeys.length > 0) {
        errors.push(`executionPolicy contains unsupported keys: ${unknownKeys.join(', ')}`);
      }
      const defaultOrderType = executionPolicy.defaultOrderType;
      if (
        defaultOrderType !== undefined &&
        defaultOrderType !== null &&
        normalizeOrderType(defaultOrderType) === null
      ) {
        errors.push('executionPolicy.defaultOrderType must be MARKET or LIMIT');
      }
      for (const key of ['stopLoss', 'target'] as const) {
        const value = executionPolicy[key];
        if (
          value !== undefined &&
          value !== null &&
          (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
        ) {
          errors.push(`executionPolicy.${key} must be a positive number`);
        }
      }
      const transport = executionPolicy.transport;
      if (
        transport !== undefined &&
        transport !== null &&
        normalizeTransport(transport) === null
      ) {
        errors.push('executionPolicy.transport must be VEGA_TALKSTRATEGY or KUBER_ALPHA');
      }
    }
  }

  const hasControl = REQUIRED_CONTROLS.some((field) => {
    const value = riskConfig[field];
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
  });
  if (!hasControl) {
    errors.push(
      `at least one risk control is required (${REQUIRED_CONTROLS.join(', ')}); ` +
        'a template with none would trade with unlimited risk',
    );
  }

  return { ok: errors.length === 0, errors };
}

function positiveNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

export function readRiskLimits(riskConfig: unknown): RiskLimits {
  if (!isPlainObject(riskConfig)) {
    return {
      maxLots: null,
      maxQuantityPerLeg: null,
      maxCapital: null,
      maxDailyLoss: null,
      maxOpenPositions: null,
      quantityMultiplier: null,
      allowedInstruments: null,
    };
  }

  const instruments = Array.isArray(riskConfig.allowedInstruments)
    ? riskConfig.allowedInstruments.filter((item): item is string => typeof item === 'string')
    : null;

  const multiplier =
    typeof riskConfig.quantityMultiplier === 'number' &&
    Number.isFinite(riskConfig.quantityMultiplier) &&
    riskConfig.quantityMultiplier > 0
      ? riskConfig.quantityMultiplier
      : null;

  const maxOpenPositions =
    typeof riskConfig.maxOpenPositions === 'number' &&
    Number.isInteger(riskConfig.maxOpenPositions) &&
    riskConfig.maxOpenPositions > 0
      ? riskConfig.maxOpenPositions
      : null;

  return {
    maxLots: positiveNumber(riskConfig.maxLots),
    maxQuantityPerLeg: positiveNumber(riskConfig.maxQuantityPerLeg),
    maxCapital: positiveNumber(riskConfig.maxCapital),
    maxDailyLoss: positiveNumber(riskConfig.maxDailyLoss),
    maxOpenPositions,
    quantityMultiplier: multiplier,
    allowedInstruments: instruments && instruments.length > 0 ? instruments : null,
  };
}

/**
 * A business id prefix for instances of this template:
 * explicit `instanceIdPrefix` → first token of the template code → provider
 * token → `ALG`. Never derived from the instrument, because the instrument is
 * already the second segment of the id.
 */
export function deriveInstancePrefix(template: {
  templateCode: string;
  riskConfig?: unknown;
}): string | undefined {
  if (isPlainObject(template.riskConfig)) {
    const explicit = template.riskConfig.instanceIdPrefix;
    if (typeof explicit === 'string' && explicit.trim().length > 0) return explicit.trim();
  }
  const firstToken = template.templateCode.split('-').find((token) => token.trim().length > 0);
  return firstToken?.trim();
}

/** The exact rule document stored on an instance at entry (Part 4.3 config version). */
export function snapshotRuleConfig(template: {
  id: string;
  templateCode: string;
  configVersion: number;
  name: string;
  riskConfig: unknown;
}): Record<string, unknown> {
  return {
    ruleTemplateId: template.id,
    templateCode: template.templateCode,
    templateName: template.name,
    configVersion: template.configVersion,
    riskConfig: template.riskConfig,
    snapshottedAt: new Date().toISOString(),
  };
}

/** Throws a 400 with every problem listed, instead of saving an unusable template. */
export function assertRiskConfig(riskConfig: unknown): void {
  const validation = validateRiskConfig(riskConfig);
  if (!validation.ok) {
    throw new BadRequestException(`invalid riskConfig: ${validation.errors.join('; ')}`);
  }
}
