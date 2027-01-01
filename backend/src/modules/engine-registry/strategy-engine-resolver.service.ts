import { createHash } from 'node:crypto';
import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { GaneshMarketDataService } from '../market-data';
import { getEngine } from './engine-catalog';
import { EngineConnectivityService } from './engine-connectivity.service';
import { EngineCapability, EngineConnectivityResult, EngineConnectivityStatus, EngineId } from './engine-registry.types';
import {
  RequirementStatus,
  ResolvedEngineDependency,
  ResolverCapability,
  ResolverOptions,
  StrategyDataValidation,
  StrategyEngineDependencyMap,
  StrategyEngineRequirement,
  StrategyLegLike,
  StrategyLike,
} from './strategy-engine-resolver.types';

/**
 * Strategy → engine dependency resolver.
 *
 * The analyzer is deterministic and config-driven: it scans the strategy's
 * rules, legs, strike/hedge/adjustment/risk/exit configuration and derives
 * capability requirements. It never routes every strategy to every engine.
 *
 * Resolution uses the Engine Registry capabilities and, for live checks, the
 * read-only EngineConnectivityService. A mandatory requirement is satisfied
 * only when a candidate engine is both READY live and not marked
 * NOT_INTEGRATED in Strategy Factory.
 */

const CAPABILITY_LABELS: Record<ResolverCapability, string> = {
  ohlc: 'Historical / candle OHLC data',
  'instrument-master': 'Instrument/contract master (expiry, strike, token, lot size)',
  'indicator-calculation': 'Technical indicator calculation',
  'portfolio-analytics': 'Portfolio analytics / P&L',
  'options-analytics': 'Options chain / premium / IV / OI analytics',
  'greeks-calculation': 'Option Greeks calculation',
  'trading-signals': 'External trading signal source',
  'strategy-orchestration': 'Strategy orchestration and certified upload',
  'order-execution': 'Authorized order execution transport',
  'realtime-market-feed': 'Real-time market data feed',
  'risk-monitoring': 'Risk monitoring',
  'adjustment-rules': 'Risk/adjustment rule orchestration',
  'margin-intelligence': 'Margin intelligence',
  'tick-distribution': 'Tick distribution',
  unsupported: 'Unsupported rule/feature',
};

const CAPABILITY_PROVIDERS: Record<Exclude<ResolverCapability, 'unsupported'>, EngineId[]> = {
  ohlc: ['ganesh'],
  'instrument-master': ['surya'],
  'indicator-calculation': ['suchak'],
  'portfolio-analytics': ['talkdelta'],
  'options-analytics': ['talkoptions'],
  'greeks-calculation': ['greeks', 'talkdelta'],
  'trading-signals': ['aalap'],
  'strategy-orchestration': ['kuber-alpha'],
  'order-execution': ['vega', 'kuber-alpha'],
  'realtime-market-feed': ['lakshmi'],
  'risk-monitoring': ['kavach'],
  'adjustment-rules': ['kavach'],
  'margin-intelligence': ['garuda'],
  'tick-distribution': ['lakshmi'],
};

const ORDERED_CAPABILITIES: ResolverCapability[] = [
  'ohlc',
  'instrument-master',
  'indicator-calculation',
  'options-analytics',
  'greeks-calculation',
  'portfolio-analytics',
  'realtime-market-feed',
  'margin-intelligence',
  'adjustment-rules',
  'risk-monitoring',
  'trading-signals',
  'strategy-orchestration',
  'order-execution',
  'tick-distribution',
  'unsupported',
];

interface DraftRequirement {
  capability: ResolverCapability;
  mandatory: boolean;
  reasons: string[];
}

interface RuleRef {
  category?: string;
  field: string;
  operator?: string;
  path: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function alias(strategy: StrategyLike, ...keys: string[]): unknown {
  for (const key of keys) {
    const value = strategy[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function normalized(value: unknown): string {
  return typeof value === 'string' ? value.trim().toUpperCase() : '';
}

function collectRuleNodes(value: unknown, path: string, out: RuleRef[]): void {
  if (value === null || value === undefined) return;
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectRuleNodes(item, `${path}[${index}]`, out));
    return;
  }
  if (!isRecord(value)) return;
  if (value.enabled === false) return;
  if (typeof value.field === 'string' && value.field.trim()) {
    out.push({
      field: value.field,
      category: typeof value.category === 'string' ? value.category : undefined,
      operator: typeof value.operator === 'string' ? value.operator : undefined,
      path,
    });
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === 'parameters' && path.endsWith('strikeConfig')) continue;
    collectRuleNodes(child, `${path}.${key}`, out);
  }
}

function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (isRecord(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys
      .filter((key) => value[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function computeConfigHash(strategy: StrategyLike): string {
  const legs = (Array.isArray(strategy.legs) ? strategy.legs : []).map((leg) => {
    const copy: Record<string, unknown> = {};
    for (const key of Object.keys(leg).sort()) {
      if (['id', 'strategyId', 'createdAt', 'updatedAt'].includes(key)) continue;
      if (leg[key] !== undefined) copy[key] = leg[key];
    }
    return copy;
  });
  const material = {
    name: strategy.name ?? null,
    family: strategy.family ?? null,
    marketSelection: alias(strategy, 'marketSelection', 'market') ?? null,
    eligibility: strategy.eligibility ?? (isRecord(alias(strategy, 'market')) ? (alias(strategy, 'market') as Record<string, unknown>).eligibility : undefined) ?? null,
    entryRules: strategy.entryRules ?? null,
    strikeConfig: alias(strategy, 'strikeConfig', 'strike') ?? null,
    hedgeConfig: alias(strategy, 'hedgeConfig', 'hedge') ?? null,
    positionSizing: alias(strategy, 'positionSizing', 'position') ?? null,
    adjustments: strategy.adjustments ?? null,
    stopLossConfig: alias(strategy, 'stopLossConfig', 'stopLoss') ?? null,
    exitConfig: alias(strategy, 'exitConfig', 'exit') ?? null,
    portfolioRules: alias(strategy, 'portfolioRules', 'portfolio') ?? null,
    journalConfig: alias(strategy, 'journalConfig', 'journal') ?? null,
    legRelationship: strategy.legRelationship ?? null,
    widthConfig: strategy.widthConfig ?? null,
    legs,
  };
  return createHash('sha256').update(stableStringify(material)).digest('hex');
}

function extractExternalProvider(strategy: StrategyLike): string | null {
  const candidates = [
    strategy.provider,
    strategy.externalSource,
    strategy.source,
    isRecord(strategy.externalSource) ? strategy.externalSource.provider : undefined,
    isRecord(strategy.source) ? strategy.source.provider : undefined,
    isRecord(strategy.sourceConnection) ? strategy.sourceConnection.provider : undefined,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim().toUpperCase();
  }
  return null;
}

function addRuleRequirements(
  rule: RuleRef,
  add: (capability: ResolverCapability, reason: string) => void,
): void {
  const category = normalized(rule.category);
  const field = rule.field.trim().toLowerCase();
  const where = `${rule.path} [${category ? `${category}.` : ''}${field}]`;

  if (category === 'TIME') return;
  if (category === 'PRICE') {
    const priceFields = new Set([
      'price', 'open', 'high', 'low', 'close', 'ltp', 'spot', 'underlying', 'last', 'wap',
    ]);
    if (!priceFields.has(field)) {
      add('unsupported', `${where} uses PRICE field "${field}" which has no verified price mapping`);
      return;
    }
    add('ohlc', `${where} requires underlying/candle prices`);
    return;
  }
  if (category === 'PREMIUM') {
    add('options-analytics', `${where} requires option premium/IV analytics`);
    return;
  }
  if (category === 'GREEKS') {
    const greekFields = new Set(['delta', 'gamma', 'theta', 'vega', 'rho', 'vanna', 'charm', 'volga', 'vomma']);
    if (!greekFields.has(field)) {
      add('unsupported', `${where} uses GREEKS field "${field}" which has no verified Greek mapping`);
      return;
    }
    add('greeks-calculation', `${where} requires option Greeks`);
    return;
  }
  if (category === 'INDICATOR') {
    add('indicator-calculation', `${where} requires indicator calculation`);
    add('ohlc', `${where} indicator calculation requires OHLC candles`);
    return;
  }
  if (category === 'VOLATILITY') {
    if (field === 'hv' || field === 'atr') {
      add('indicator-calculation', `${where} requires volatility indicator calculation`);
      add('ohlc', `${where} volatility calculation requires OHLC candles`);
      return;
    }
    if (field === 'iv_hv_ratio') {
      add('options-analytics', `${where} requires option IV analytics`);
      add('indicator-calculation', `${where} requires HV computation`);
      add('ohlc', `${where} HV computation requires OHLC candles`);
      return;
    }
    add('options-analytics', `${where} requires IV/option analytics`);
    return;
  }
  if (category === 'PROBABILITY' || category === 'AI') {
    add('unsupported', `${where} uses ${category} category which has no verified runtime evaluator`);
    return;
  }
  if (category) {
    add('unsupported', `${where} uses unknown rule category ${category}`);
    return;
  }

  // No category: infer from the field name (e.g. exitConfig.parameters rules).
  const timeFields = new Set(['time', 'day_of_week', 'days_to_expiry', 'expiry', 'date']);
  const priceFields = new Set(['price', 'open', 'high', 'low', 'close', 'ltp', 'spot', 'underlying', 'last']);
  const greekFields = new Set(['delta', 'gamma', 'theta', 'vega', 'rho']);
  const indicatorFields = new Set([
    'rsi', 'ema', 'sma', 'macd', 'macd_signal', 'macd_histogram', 'bb_upper', 'bb_lower',
    'bb_middle', 'atr', 'adx', 'supertrend', 'vwap', 'volume', 'obv',
  ]);
  if (timeFields.has(field)) return;
  if (priceFields.has(field)) {
    add('ohlc', `${where} requires underlying/candle prices`);
    return;
  }
  if (greekFields.has(field)) {
    add('greeks-calculation', `${where} requires option Greeks`);
    return;
  }
  if (indicatorFields.has(field)) {
    add('indicator-calculation', `${where} requires indicator calculation`);
    add('ohlc', `${where} indicator calculation requires OHLC candles`);
    return;
  }
  if (field === 'hv') {
    add('indicator-calculation', `${where} requires HV calculation`);
    add('ohlc', `${where} HV calculation requires OHLC candles`);
    return;
  }
  if (field === 'iv_hv_ratio') {
    add('options-analytics', `${where} requires option IV analytics`);
    add('indicator-calculation', `${where} requires HV calculation`);
    add('ohlc', `${where} HV calculation requires OHLC candles`);
    return;
  }
  if (field === 'iv' || field.startsWith('iv_') || field.includes('iv_percentile') || field.includes('iv_rank')) {
    add('options-analytics', `${where} requires IV/option analytics`);
    return;
  }
  if (field.includes('premium')) {
    add('options-analytics', `${where} requires option premium analytics`);
    return;
  }
  add('unsupported', `${where} references a field with no verified engine mapping`);
}

function addStopRequirements(
  type: string | null | undefined,
  path: string,
  add: (capability: ResolverCapability, reason: string) => void,
): void {
  const stopType = normalized(type);
  if (!stopType || stopType === 'NONE' || stopType === 'DYNAMIC') return;
  if (['COMBINED_PREMIUM', 'LEG_PREMIUM', 'PREMIUM'].includes(stopType)) {
    add('options-analytics', `${path}: stop type ${stopType} requires option premium analytics`);
    return;
  }
  if (['ATR', 'VWAP', 'EMA', 'SMA', 'SUPERTREND'].includes(stopType)) {
    add('indicator-calculation', `${path}: stop type ${stopType} requires indicator calculation`);
    add('ohlc', `${path}: stop type ${stopType} requires OHLC candles`);
    return;
  }
  if (['DELTA', 'GAMMA', 'THETA', 'VEGA'].includes(stopType)) {
    add('greeks-calculation', `${path}: stop type ${stopType} requires option Greeks`);
    return;
  }
  if (['PORTFOLIO', 'EMERGENCY'].includes(stopType)) {
    add('portfolio-analytics', `${path}: stop type ${stopType} requires portfolio analytics`);
    return;
  }
  add('unsupported', `${path}: stop type ${stopType} has no mapped engine capability`);
}

function addExitRequirements(
  type: string | null | undefined,
  path: string,
  add: (capability: ResolverCapability, reason: string) => void,
): void {
  const exitType = normalized(type);
  if (!exitType || exitType === 'NONE' || exitType === 'TIME') return;
  if (['TARGET_POINTS', 'TARGET_PERCENT', 'PREMIUM', 'TRAILING', 'PARTIAL', 'IV_CRUSH'].includes(exitType)) {
    add('options-analytics', `${path}: exit type ${exitType} requires option premium/IV analytics`);
    return;
  }
  if (exitType === 'THETA_CAPTURE') {
    add('greeks-calculation', `${path}: exit type THETA_CAPTURE requires option Greeks`);
    add('options-analytics', `${path}: exit type THETA_CAPTURE requires option premium analytics`);
    return;
  }
  if (exitType === 'AI') {
    add('unsupported', `${path}: AI exit has no verified runtime evaluator`);
    return;
  }
  add('unsupported', `${path}: exit type ${exitType} has no mapped engine capability`);
}

function extractEligibility(strategy: StrategyLike): Record<string, unknown>[] {
  const raw =
    strategy.eligibility ??
    (isRecord(alias(strategy, 'market')) ? (alias(strategy, 'market') as Record<string, unknown>).eligibility : undefined);
  if (Array.isArray(raw)) return raw.filter(isRecord);
  if (isRecord(raw) && Array.isArray(raw.rules)) return raw.rules.filter(isRecord);
  return [];
}

/**
 * Pure requirement extractor. Returns capabilities required by this strategy
 * configuration with exact reasons (paths/fields). No network/DB access.
 */
export function analyzeStrategyRequirements(
  strategy: StrategyLike,
): { requirements: DraftRequirement[]; configHash: string } {
  const byCapability = new Map<ResolverCapability, { mandatory: boolean; reasons: Set<string> }>();
  const add = (capability: ResolverCapability, reason: string): void => {
    const existing = byCapability.get(capability);
    if (existing) {
      existing.reasons.add(reason);
      existing.mandatory = true;
    } else {
      byCapability.set(capability, { mandatory: true, reasons: new Set([reason]) });
    }
  };

  const entryRules = strategy.entryRules;
  const stopLoss = alias(strategy, 'stopLossConfig', 'stopLoss');
  const exit = alias(strategy, 'exitConfig', 'exit');
  const hedge = alias(strategy, 'hedgeConfig', 'hedge');
  const strike = alias(strategy, 'strikeConfig', 'strike');
  const portfolio = alias(strategy, 'portfolioRules', 'portfolio');
  const position = alias(strategy, 'positionSizing', 'position');
  const adjustmentsRaw = strategy.adjustments;
  const adjustments = Array.isArray(adjustmentsRaw)
    ? adjustmentsRaw.filter(isRecord)
    : isRecord(adjustmentsRaw) && Array.isArray(adjustmentsRaw.templates)
      ? adjustmentsRaw.templates.filter(isRecord)
      : [];

  // 1. Rules in entry/stop/exit/hedge/portfolio/adjustments.
  const ruleRefs: RuleRef[] = [];
  collectRuleNodes(entryRules, 'entryRules', ruleRefs);

  if (isRecord(stopLoss) && stopLoss.enabled !== false) {
    collectRuleNodes(stopLoss.conditionalStop, 'stopLossConfig.conditionalStop', ruleRefs);
  }
  if (isRecord(exit) && exit.enabled !== false) {
    collectRuleNodes(exit.parameters, 'exitConfig.parameters', ruleRefs);
  }
  if (isRecord(hedge) && hedge.enabled !== false) {
    collectRuleNodes(hedge.rehedgeRules, 'hedgeConfig.rehedgeRules', ruleRefs);
  }
  if (isRecord(portfolio)) {
    collectRuleNodes(portfolio.strategyDisableRules, 'portfolioRules.strategyDisableRules', ruleRefs);
  }
  adjustments.forEach((adjustment, index) => {
    if (adjustment.enabled === false) return;
    collectRuleNodes(adjustment.trigger, `adjustments[${index}].trigger`, ruleRefs);
    collectRuleNodes(adjustment.conditions, `adjustments[${index}].conditions`, ruleRefs);
  });
  for (const rule of ruleRefs) addRuleRequirements(rule, add);

  // 2. Eligibility filters.
  extractEligibility(strategy).forEach((rule, index) => {
    if (rule.enabled === false) return;
    const condition = normalized(rule.condition ?? rule.type);
    const path = `eligibility[${index}] (${condition || 'UNKNOWN'})`;
    if (condition === 'TRENDING' || condition === 'RANGE_BOUND') {
      add('indicator-calculation', `${path} requires trend/range indicator calculation`);
      add('ohlc', `${path} requires OHLC candles`);
    } else if (condition === 'VOLATILE') {
      add('indicator-calculation', `${path} requires volatility indicator calculation`);
      add('ohlc', `${path} requires OHLC candles`);
      if (isRecord(rule.parameters)) {
        const keys = Object.keys(rule.parameters).map((key) => key.toLowerCase());
        if (keys.some((key) => key.includes('iv'))) {
          add('options-analytics', `${path} parameters require IV analytics`);
        }
      }
    } else if (condition === 'GAP') {
      add('ohlc', `${path} requires gap/OHLC analysis`);
    } else if (condition === 'IV_CRUSH' || condition === 'IV_EXPANSION') {
      add('options-analytics', `${path} requires IV analytics`);
    } else if (condition === 'AI_SUGGESTED') {
      add('unsupported', `${path} has no verified evaluator`);
    }
  });

  // 3. Stop/exit configuration.
  if (isRecord(stopLoss) && stopLoss.enabled !== false) {
    addStopRequirements(stopLoss.type as string | undefined, 'stopLossConfig', add);
  }
  if (isRecord(exit) && exit.enabled !== false) {
    addExitRequirements(exit.type as string | undefined, 'exitConfig', add);
    const partial = exit.partialExit;
    if (Array.isArray(partial) && partial.length > 0) {
      add('options-analytics', 'exitConfig.partialExit requires live option premium analytics');
    }
  }

  // 4. Adjustments and hedge logic.
  adjustments.forEach((adjustment, index) => {
    if (adjustment.enabled === false) return;
    add(
      'adjustment-rules',
      `adjustments[${index}] (${String(adjustment.type ?? 'UNKNOWN')} / ${String(adjustment.action ?? 'UNKNOWN')}) requires risk/adjustment orchestration`,
    );
  });
  if (isRecord(hedge) && normalized(hedge.type) && normalized(hedge.type) !== 'NONE') {
    add('adjustment-rules', `hedgeConfig.type=${normalized(hedge.type)} requires hedge/adjustment logic`);
  }
  if (ruleRefs.some((rule) => rule.path.startsWith('hedgeConfig.rehedgeRules'))) {
    add('adjustment-rules', 'hedgeConfig.rehedgeRules requires adjustment orchestration');
  }

  // 5. Option legs / contract + option-chain requirements.
  const legs: StrategyLegLike[] = (Array.isArray(strategy.legs) ? strategy.legs : []).filter(
    (leg) => leg && leg.enabled !== false,
  );
  if (legs.length > 0) {
    legs.forEach((leg, index) => {
      const label = `legs[${leg.legNumber ?? index + 1}]`;
      const token = leg.instrumentToken ?? leg.token;
      const hasToken = token !== undefined && token !== null && String(token).trim() !== '';
      const strikeMethod = normalized(leg.strikeMethod);
      const expiry = normalized(leg.expiry);
      if (!hasToken || strikeMethod !== 'FIXED_PRICE' || ['WEEKLY', 'MONTHLY', 'QUARTERLY'].includes(expiry)) {
        add(
          'instrument-master',
          `${label} requires contract/expiry/token resolution (strikeMethod=${strikeMethod || 'UNSET'}, expiry=${expiry || 'UNSET'})`,
        );
      }
      if (
        strikeMethod !== 'FIXED_PRICE' ||
        leg.delta != null ||
        leg.premium != null ||
        leg.probability != null ||
        leg.targetCredit != null
      ) {
        add(
          'options-analytics',
          `${label} strike/premium selection (${strikeMethod || 'UNSET'}) requires option-chain/premium analytics`,
        );
      }
      if (leg.independentStop || leg.stopType) {
        addStopRequirements(leg.stopType, `${label}.stopType`, add);
      }
      if (leg.independentExit || leg.exitType) {
        addExitRequirements(leg.exitType, `${label}.exitType`, add);
      }
    });
  } else if (isRecord(strike) && normalized(strike.type) && normalized(strike.type) !== 'FIXED_PRICE') {
    add('options-analytics', `strikeConfig.type=${normalized(strike.type)} requires option-chain analytics`);
  }
  if (isRecord(strike)) {
    const strikeType = normalized(strike.type);
    if (strikeType && strikeType !== 'FIXED_PRICE') {
      add('options-analytics', `strikeConfig.type=${strikeType} requires option-chain analytics`);
    }
  }

  // 6. Portfolio risk limits / sizing.
  if (isRecord(portfolio)) {
    const greekKeys = ['maxDelta', 'maxGamma', 'maxVega', 'maxTheta'].filter((key) => {
      const value = portfolio[key];
      return value !== undefined && value !== null && Number(value) !== 0;
    });
    if (greekKeys.length > 0) {
      add(
        'greeks-calculation',
        `portfolioRules.${greekKeys.join('/')} require Greeks calculation for risk limits`,
      );
    }
    const maxMargin = Number(portfolio.maxMargin);
    if (Number.isFinite(maxMargin) && maxMargin > 0) {
      add('margin-intelligence', 'portfolioRules.maxMargin requires margin calculation/monitoring');
    }
  }
  if (isRecord(position) && normalized(position.unit) === 'MARGIN') {
    add('margin-intelligence', 'positionSizing.unit=MARGIN requires margin calculation');
  }

  // 7. External signal source (when strategy metadata declares one).
  const provider = extractExternalProvider(strategy);
  if (provider) {
    if (provider === 'AALAP') {
      add('trading-signals', 'strategy declares external provider AALAP');
    } else {
      add('unsupported', `strategy declares external provider ${provider} with no registered adapter capability`);
    }
  }

  const requirements: DraftRequirement[] = [];
  for (const capability of ORDERED_CAPABILITIES) {
    const entry = byCapability.get(capability);
    if (!entry) continue;
    requirements.push({
      capability,
      mandatory: entry.mandatory,
      reasons: Array.from(entry.reasons).sort(),
    });
  }
  return { requirements, configHash: computeConfigHash(strategy) };
}

function providersFor(capability: ResolverCapability, _env: NodeJS.ProcessEnv): EngineId[] {
  if (capability === 'unsupported') return [];
  // Stage 2: Strategy Factory holds no order/execution transport. If a caller
  // explicitly asks for `order-execution`, map it to the Kuber Alpha boundary
  // (execution engine connectivity is owned by Kuber Alpha, not Strategy Factory).
  if (capability === 'order-execution') return ['kuber-alpha'];
  return [...CAPABILITY_PROVIDERS[capability]];
}

function engineUsable(
  engineId: EngineId,
  results: Map<string, EngineConnectivityResult>,
): { usable: boolean; status: string; integration: string; reason?: string } {
  const descriptor = getEngine(engineId);
  const result = results.get(engineId);
  const integration = descriptor?.integration.status ?? 'NOT_INTEGRATED';
  const status = result?.status ?? 'NOT_CHECKED';
  if (!result) {
    return { usable: false, status, integration, reason: `${engineId} connectivity was not checked` };
  }
  if (status !== 'READY') {
    return { usable: false, status, integration, reason: `${engineId} connectivity is ${status}` };
  }
  if (integration === 'NOT_INTEGRATED') {
    return {
      usable: false,
      status,
      integration,
      reason: `${engineId} is READY but has no Strategy Factory integration path (NOT_INTEGRATED)`,
    };
  }
  return { usable: true, status, integration };
}

/**
 * Builds the dependency map from extracted requirements and optional live
 * connectivity results. Pure and deterministic for the same inputs/time.
 */
export function buildStrategyDependencyMap(
  strategy: StrategyLike,
  analysis: { requirements: DraftRequirement[]; configHash: string },
  connectivityResults: EngineConnectivityResult[] | null,
  options: ResolverOptions = {},
): StrategyEngineDependencyMap {
  const env = options.env ?? process.env;
  const now = options.now ?? new Date();
  const includeExecution = options.includeExecution !== false;
  const requireLiveData = options.requireLiveData !== false;
  const liveCheck = connectivityResults !== null;

  // Add deployment/live requirements at resolution time so pure analyzer tests
  // can pass options explicitly.
  const draft: DraftRequirement[] = analysis.requirements.map((req) => ({
    capability: req.capability,
    mandatory: req.mandatory,
    reasons: [...req.reasons],
  }));
  const ensure = (capability: ResolverCapability, reason: string): void => {
    const existing = draft.find((req) => req.capability === capability);
    if (existing) {
      if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
    } else {
      draft.push({ capability, mandatory: true, reasons: [reason] });
    }
  };
  if (requireLiveData) {
    ensure('realtime-market-feed', 'live strategy evaluation requires a real-time market data feed');
  }
  if (includeExecution) {
    ensure('strategy-orchestration', 'publishing/deployment readiness requires Kuber Alpha orchestration (canonical import and governance); execution is owned by Kuber Alpha');
  }
  draft.sort(
    (a, b) => ORDERED_CAPABILITIES.indexOf(a.capability) - ORDERED_CAPABILITIES.indexOf(b.capability),
  );

  const resultMap = new Map<string, EngineConnectivityResult>();
  for (const result of connectivityResults ?? []) resultMap.set(result.engineId, result);

  const requirements: StrategyEngineRequirement[] = [];
  const blockingReasons: string[] = [];
  const unresolved: Array<{ capability: 'unsupported'; reasons: string[] }> = [];
  const engineState = new Map<
    EngineId,
    {
      level: 'REQUIRED' | 'OPTIONAL';
      capabilities: Set<EngineCapability>;
      reasons: Set<string>;
      blockingReasons: Set<string>;
    }
  >();

  const touchEngine = (engineId: EngineId, level: 'REQUIRED' | 'OPTIONAL'): void => {
    const existing = engineState.get(engineId);
    if (!existing) {
      engineState.set(engineId, {
        level,
        capabilities: new Set<EngineCapability>(),
        reasons: new Set<string>(),
        blockingReasons: new Set<string>(),
      });
      return;
    }
    if (level === 'REQUIRED') existing.level = 'REQUIRED';
  };

  for (const req of draft) {
    if (req.capability === 'unsupported') {
      const reasons = [...req.reasons];
      unresolved.push({ capability: 'unsupported', reasons });
      const block = `Unsupported/unmapped requirements: ${reasons.join('; ')}`;
      blockingReasons.push(block);
      requirements.push({
        capability: 'unsupported',
        label: CAPABILITY_LABELS.unsupported,
        mandatory: true,
        reasons,
        candidateEngineIds: [],
        preferenceOrder: [],
        selectedEngineId: null,
        status: 'UNSATISFIED',
        blockingReasons: [block],
      });
      continue;
    }

    const preferenceOrder = providersFor(req.capability, env);
    let selectedEngineId: EngineId | null = preferenceOrder[0] ?? null;
    let status: RequirementStatus = 'NOT_CHECKED';
    const requirementBlocks: string[] = [];

    if (!liveCheck) {
      status = 'NOT_CHECKED';
    } else {
      let selected = preferenceOrder.find((engineId) => engineUsable(engineId, resultMap).usable);
      if (!selected) {
        selected = preferenceOrder[0] ?? null;
        status = 'UNSATISFIED';
        requirementBlocks.push(
          `No usable READY provider for ${req.capability} (${preferenceOrder
            .map((engineId) => `${engineId}=${resultMap.get(engineId)?.status ?? 'NOT_CHECKED'}`)
            .join(', ')})`,
        );
      } else {
        status = 'SATISFIED';
      }
      selectedEngineId = selected;

      if (!selected) {
        status = 'UNSATISFIED';
        requirementBlocks.push(`No registered engine provides capability ${req.capability}`);
      } else {
        const check = engineUsable(selected, resultMap);
        if (!check.usable) {
          status = 'UNSATISFIED';
          requirementBlocks.push(check.reason ?? `${selected} is not usable`);
        }
      }

    }

    const requirement: StrategyEngineRequirement = {
      capability: req.capability,
      label: CAPABILITY_LABELS[req.capability],
      mandatory: req.mandatory,
      reasons: req.reasons,
      candidateEngineIds: [...preferenceOrder],
      preferenceOrder,
      selectedEngineId,
      status,
      blockingReasons: requirementBlocks,
    };
    requirements.push(requirement);
    if (req.mandatory && status === 'UNSATISFIED') {
      blockingReasons.push(...requirementBlocks.map((reason) => `${req.capability}: ${reason}`));
    }

    for (const engineId of preferenceOrder) {
      const isSelected = engineId === selectedEngineId;
      touchEngine(engineId, isSelected ? 'REQUIRED' : 'OPTIONAL');
      const state = engineState.get(engineId)!;
      state.capabilities.add(req.capability);
      if (isSelected) {
        req.reasons.forEach((reason) => state.reasons.add(reason));
        requirementBlocks.forEach((reason) => state.blockingReasons.add(reason));
      } else {
        state.reasons.add(`Alternative candidate for ${req.capability}`);
      }
    }
  }

  const engines: ResolvedEngineDependency[] = Array.from(engineState.entries())
    .map(([engineId, state]) => {
      const descriptor = getEngine(engineId);
      const result = resultMap.get(engineId);
      const connectivityStatus: EngineConnectivityStatus | 'NOT_CHECKED' =
        result?.status ?? 'NOT_CHECKED';
      const check = liveCheck ? engineUsable(engineId, resultMap) : null;
      const freshBlocking = new Set(state.blockingReasons);
      if (liveCheck && state.level === 'REQUIRED') {
        if (!result) {
          freshBlocking.add(`${engineId} connectivity was not checked`);
        } else if (result.status !== 'READY') {
          freshBlocking.add(`${engineId} connectivity is ${result.status}`);
        } else if (descriptor?.integration.status === 'NOT_INTEGRATED') {
          freshBlocking.add(`${engineId} is READY but has no Strategy Factory integration path`);
        }
      }
      return {
        engineId,
        engineName: descriptor?.name ?? engineId,
        requirement: state.level,
        capabilities: Array.from(state.capabilities),
        reasons: Array.from(state.reasons).sort(),
        integrationStatus: descriptor?.integration.status ?? 'NOT_INTEGRATED',
        connectivityStatus,
        ready: Boolean(check?.usable),
        blockingReasons: Array.from(freshBlocking).sort(),
      };
    })
    .sort((a, b) => {
      if (a.requirement !== b.requirement) return a.requirement === 'REQUIRED' ? -1 : 1;
      return a.engineId.localeCompare(b.engineId);
    });

  if (!liveCheck) {
    if (unresolved.length === 0) {
      blockingReasons.push('CONNECTIVITY_CHECK_REQUIRED');
    }
  }

  const deployable = liveCheck && blockingReasons.length === 0;
  const verdict = !liveCheck
    ? unresolved.length > 0
      ? 'BLOCKED'
      : 'CONNECTIVITY_CHECK_REQUIRED'
    : deployable
      ? 'READY'
      : 'BLOCKED';

  return {
    strategyId: strategy.id ?? 'unknown',
    strategyName: strategy.name ?? 'unnamed',
    strategyVersion: typeof strategy.version === 'string' ? strategy.version : null,
    strategyFamily: typeof strategy.family === 'string' ? strategy.family : null,
    strategyStatus: typeof strategy.status === 'string' ? strategy.status : null,
    configHash: analysis.configHash,
    generatedAt: now.toISOString(),
    liveCheck,
    readinessEvaluated: liveCheck,
    includeExecution,
    requireLiveData,
    // Stage 2: Strategy Factory has no direct execution transport; Kuber Alpha
    // owns execution. Kept as 'NONE' for response-shape compatibility.
    executionTransport: 'NONE',
    verdict,
    deployable,
    blockingReasons: Array.from(new Set(blockingReasons)),
    unresolved,
    requirements,
    engines,
  };
}

@Injectable()
export class StrategyEngineResolverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly connectivity: EngineConnectivityService,
    @Optional() private readonly ganeshData?: GaneshMarketDataService,
  ) {}

  /**
   * Resolve dependencies for a saved strategy. With `live` true (default) it
   * runs read-only connectivity probes for every candidate engine.
   */
  async evaluateStrategy(
    strategyId: string,
    options: ResolverOptions & { live?: boolean } = {},
  ): Promise<StrategyEngineDependencyMap> {
    const strategy = await this.prisma.strategy.findUnique({
      where: { id: strategyId },
      include: { legs: { orderBy: { legNumber: 'asc' } } },
    });
    if (!strategy) {
      throw new NotFoundException({
        code: 'STRATEGY_NOT_FOUND',
        message: `Strategy "${strategyId}" not found`,
      });
    }
    return this.evaluateLoadedStrategy(strategy as unknown as StrategyLike, options);
  }

  async evaluateLoadedStrategy(
    strategy: StrategyLike,
    options: ResolverOptions & { live?: boolean } = {},
  ): Promise<StrategyEngineDependencyMap> {
    const live = options.live !== false;
    const analysis = analyzeStrategyRequirements(strategy);
    let results: EngineConnectivityResult[] | null = null;
    if (live) {
      const env = options.env ?? process.env;
      const candidateIds = new Set<string>();
      for (const req of analysis.requirements) {
        if (req.capability === 'unsupported') continue;
        for (const id of providersFor(req.capability, env)) candidateIds.add(id);
      }
      if (options.requireLiveData !== false) {
        for (const id of providersFor('realtime-market-feed', env)) candidateIds.add(id);
      }
      if (options.includeExecution !== false) {
        for (const id of providersFor('strategy-orchestration', env)) candidateIds.add(id);
        for (const id of providersFor('order-execution', env)) candidateIds.add(id);
      }
      results = await this.connectivity.checkAll({ env }, Array.from(candidateIds));
    }
    const map = buildStrategyDependencyMap(strategy, analysis, results, options);

    // Data-quality gate: if the strategy needs OHLC and Ganesh connectivity is
    // READY, require a fresh candle window through the Ganesh freshness gate.
    // A connectivity/auth success alone must not mark OHLC data ready.
    if (
      live &&
      this.ganeshData &&
      analysis.requirements.some((req) => req.capability === 'ohlc') &&
      results?.some((result) => result.engineId === 'ganesh' && result.status === 'READY')
    ) {
      const env = options.env ?? process.env;
      const validation = await this.validateGaneshFreshness(strategy, env);
      map.dataValidation = [...(map.dataValidation ?? []), validation];
      if (!validation.ok) {
        const reason = `ohlc: Ganesh data freshness gate failed (${validation.code ?? 'GANESH_DATA_GATE_FAILED'}): ${validation.detail}`;
        map.blockingReasons = Array.from(new Set([...map.blockingReasons, reason]));
        map.deployable = false;
        map.verdict = 'BLOCKED';
        const ganesh = map.engines.find((engine) => engine.engineId === 'ganesh');
        if (ganesh) {
          ganesh.ready = false;
          ganesh.blockingReasons = Array.from(new Set([...ganesh.blockingReasons, reason])).sort();
        }
      }
    }
    return map;
  }

  private async validateGaneshFreshness(
    strategy: StrategyLike,
    env: NodeJS.ProcessEnv,
  ): Promise<StrategyDataValidation> {
    const checkedAt = new Date().toISOString();
    const indexTokenMap: Record<string, number> = {
      NIFTY: 4,
      'NIFTY 50': 4,
      BANKNIFTY: 8,
      'NIFTY BANK': 8,
      SENSEX: 12,
    };
    const market = alias(strategy, 'marketSelection', 'market');
    const indices =
      isRecord(market) && Array.isArray(market.indices)
        ? market.indices.filter((item): item is string => typeof item === 'string')
        : [];
    const underlying = indices.map((item) => item.toUpperCase()).find((item) => indexTokenMap[item]);
    const envToken = Number(env.GANESH_PROBE_TOKEN);
    const token = Number.isFinite(envToken) && envToken > 0
      ? envToken
      : underlying
        ? indexTokenMap[underlying]
        : 4;
    try {
      const result = await this.ganeshData!.getOhlc({
        token,
        instrument: 'IXCM',
        bucketSize: '1 min',
        lookbackMinutes: 60,
        pageSize: 500,
        requireFresh: true,
      });
      return {
        engineId: 'ganesh',
        capability: 'ohlc',
        ok: result.freshness.status === 'FRESH',
        code: result.freshness.status,
        detail: `${result.candles.length} candles, latest=${result.freshness.latestTimestamp ?? 'none'}, ageMs=${result.freshness.ageMs ?? 'n/a'}`,
        checkedAt,
      };
    } catch (error: any) {
      const response = error && typeof error.getResponse === 'function' ? error.getResponse() : null;
      const code =
        response && typeof response === 'object' && typeof response.code === 'string'
          ? response.code
          : 'GANESH_DATA_GATE_FAILED';
      const freshness =
        response && typeof response === 'object' && response.freshness
          ? response.freshness
          : null;
      const issues =
        freshness && Array.isArray(freshness.issues) && freshness.issues.length > 0
          ? freshness.issues.join('; ')
          : error instanceof Error
            ? error.message
            : 'Ganesh freshness validation failed';
      return {
        engineId: 'ganesh',
        capability: 'ohlc',
        ok: false,
        code,
        detail: issues,
        checkedAt,
      };
    }
  }

  /** Static (no network) dependency map for a supplied strategy object. */
  previewStrategy(
    strategy: StrategyLike,
    options: ResolverOptions = {},
  ): StrategyEngineDependencyMap {
    const analysis = analyzeStrategyRequirements(strategy);
    return buildStrategyDependencyMap(strategy, analysis, null, options);
  }
}
