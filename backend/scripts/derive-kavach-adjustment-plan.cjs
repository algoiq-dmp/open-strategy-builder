/**
 * Kavach Adjustment Plan derivation helper (KAVACH_ADJUSTMENT_CONFIGURATION_SCHEMA.md).
 *
 * Builds a conservative, deterministic starting `adjustmentPlan` for an existing
 * strategy (source JSON or Strategy row) without inventing backtested thresholds:
 *   - kavachMonitoringEnabled = true for every strategy
 *   - adjustmentRulesEnabled = true whenever the strategy has at least one enabled
 *     legacy adjustment rule that maps to a usable trigger stage (regardless of the
 *     previous riskPolicy.adjustment.enabled flag, so backfilled MST-02..05 plans
 *     stay enabled on re-run). Strategies with no legacy adjustments (e.g.
 *     n20-19-nifty-box-spread) remain explicitly adjustment-disabled.
 *   - stages: one per enabled legacy adjustment (max 3, ordered by priority);
 *     delta/price trigger rules map into trigger.delta/trigger.price and the
 *     remaining non-delta/price rules are preserved as canonical RuleGroup
 *     `conditions`. Delta threshold falls back to riskPolicy.adjustment
 *     .deltaAdjustmentThreshold only when > 0.
 *   - template: deterministic selection from family/leg structure:
 *       ratio/backspread -> RATIO_SPREAD_1_1 (mirrors option legs, equal ratios)
 *       bull call / bull put / structural bull debit-CE or credit-PE spread -> BULL_SPREAD
 *       bear put / bear call / structural bear spread -> BEAR_SPREAD
 *       long-premium volatility / momentum option buying -> STRADDLE_BUY
 *       short-premium / other structures -> SYNTHETIC_STRANGLE_SELL
 *   - common template params: lots=1, quantityMultiplier=1, maxQuantity=1,
 *     expirySelection STRATEGY_LEG, MARKET orders, standard dependency/recovery defaults.
 *   - when plan enabled: riskPolicy.adjustment.permittedAdjustmentTypes gains the
 *     chosen template type(s) (existing legacy entries preserved).
 *     For a previously disabled adjustment policy that is newly enabled by
 *     derivation, conservative defaults are filled:
 *       enabled=true, maxAdjustmentCount=min(3, max(1, enabled legacy count)),
 *       adjustmentLossThreshold=permittedLossRange.maxLoss=half final stop loss
 *       maxLossAmount (or |pnlThreshold|/2, fallback 1000) with minLoss=0,
 *       deltaAdjustmentThreshold from first legacy delta trigger (fallback 0.2),
 *       maxDeltaExposure=|portfolio.rules maxDelta| (when >0),
 *       maxExposureAfterAdjustment={maxDeltaExposure, maxNotional=maxCapital},
 *       postAdjustmentRiskValidation=true. Final stopLoss is never modified.
 *     Already-enabled policies keep their existing thresholds; only template
 *     types / minimum count are maintained (idempotent re-run).
 *   - when plan disabled: stages=[] and riskPolicy is left untouched.
 *
 * These values are a conservative starting configuration, not claimed optimal.
 * None of the derived thresholds are backtested.
 */

const ADJUSTMENT_PERMITTED_TYPES = [
  'STRADDLE_BUY',
  'SYNTHETIC_STRANGLE_BUY',
  'SYNTHETIC_STRANGLE_SELL',
  'BULL_SPREAD',
  'BEAR_SPREAD',
  'RATIO_SPREAD_1_1',
];

const FIELD_CATEGORY = {
  price: 'PRICE', open: 'PRICE', high: 'PRICE', low: 'PRICE', close: 'PRICE',
  time: 'TIME', day_of_week: 'TIME', days_to_expiry: 'TIME',
  option_premium: 'PREMIUM', premium_pct: 'PREMIUM', iv_percentile: 'PREMIUM',
  delta: 'GREEKS', gamma: 'GREEKS', theta: 'GREEKS', vega: 'GREEKS',
  rsi: 'INDICATOR', ema: 'INDICATOR', sma: 'INDICATOR', macd: 'INDICATOR',
  bb_upper: 'INDICATOR', bb_lower: 'INDICATOR',
  iv: 'VOLATILITY', hv: 'VOLATILITY', iv_hv_ratio: 'VOLATILITY', atr: 'VOLATILITY',
};

const VALID_CATEGORIES = new Set(['PRICE', 'TIME', 'PREMIUM', 'GREEKS', 'INDICATOR', 'VOLATILITY']);
const VALID_OPERATORS = new Set(['>', '<', '>=', '<=', '==', '!=', 'CROSSES_ABOVE', 'CROSSES_BELOW', 'BETWEEN']);

function toFiniteNumber(value, fallback = 0) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function upper(value) {
  return String(value == null ? '' : value).trim().toUpperCase();
}

function cloneJson(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function canonicalizeForCompare(value) {
  if (Array.isArray(value)) return value.map(canonicalizeForCompare);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonicalizeForCompare(value[key]);
    return out;
  }
  return value;
}

function stableJson(value) {
  if (value === undefined) return 'undefined';
  return JSON.stringify(canonicalizeForCompare(value));
}

function isValidTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

function buildStrategyView(strategy) {
  const info = strategy.info || {};
  const marketSelection =
    strategy.marketSelection && typeof strategy.marketSelection === 'object'
      ? strategy.marketSelection
      : strategy.market && typeof strategy.market === 'object'
        ? strategy.market
        : {};
  return {
    id: strategy.id,
    name: info.name || strategy.name || '',
    family: upper(info.family || strategy.family || ''),
    marketSelection,
    adjustments: Array.isArray(strategy.adjustments) ? strategy.adjustments : [],
    legs: Array.isArray(strategy.legs) ? strategy.legs : [],
    riskPolicy:
      strategy.riskPolicy && typeof strategy.riskPolicy === 'object' && !Array.isArray(strategy.riskPolicy)
        ? strategy.riskPolicy
        : null,
    portfolioRules:
      strategy.portfolioRules && typeof strategy.portfolioRules === 'object' && !Array.isArray(strategy.portfolioRules)
        ? strategy.portfolioRules
        : strategy.portfolio && typeof strategy.portfolio === 'object' && !Array.isArray(strategy.portfolio)
          ? strategy.portfolio
          : null,
  };
}

function deriveUnderlying(view) {
  const ms = view.marketSelection || {};
  if (Array.isArray(ms.indices) && typeof ms.indices[0] === 'string' && ms.indices[0].trim()) {
    return ms.indices[0].trim().toUpperCase();
  }
  if (typeof ms.underlying === 'string' && ms.underlying.trim()) {
    return ms.underlying.trim().toUpperCase();
  }
  for (const leg of view.legs) {
    if (leg && typeof leg.underlying === 'string' && leg.underlying.trim()) {
      return leg.underlying.trim().toUpperCase();
    }
  }
  const match = String(view.name || '').toUpperCase().match(/\b(BANKNIFTY|FINNIFTY|MIDCPNIFTY|NIFTY|SENSEX|BANKEX)\b/);
  if (match) return match[1];
  return 'NIFTY';
}

function deriveExpiryType(view) {
  const ms = view.marketSelection || {};
  if (Array.isArray(ms.expiry)) {
    for (const entry of ms.expiry) {
      const value = upper(entry);
      if (['WEEKLY', 'MONTHLY', 'QUARTERLY'].includes(value)) return value;
      if (value === 'CUSTOM') return 'ANY';
      if (value === 'ANY') return 'ANY';
    }
  }
  for (const leg of view.legs) {
    const value = upper(leg && leg.expiry);
    if (['WEEKLY', 'MONTHLY', 'QUARTERLY'].includes(value)) return value;
  }
  return 'WEEKLY';
}

function deriveTradingSession(view) {
  const ms = view.marketSelection || {};
  const hours = ms.tradingHours && typeof ms.tradingHours === 'object' ? ms.tradingHours : {};
  let start = isValidTime(hours.start) ? hours.start.trim() : '09:15';
  let end = isValidTime(hours.end) ? hours.end.trim() : '15:30';
  if (start >= end) {
    start = '09:15';
    end = '15:30';
  }
  return { start, end };
}

function flattenRuleLeaves(group, out = []) {
  if (!group || typeof group !== 'object') return out;
  const rules = Array.isArray(group.rules) ? group.rules : [];
  for (const item of rules) {
    if (!item || typeof item !== 'object') continue;
    if (Array.isArray(item.rules)) {
      flattenRuleLeaves(item, out);
    } else if (typeof item.field === 'string') {
      out.push(item);
    }
  }
  return out;
}

function mapOperator(rawOperator) {
  const op = String(rawOperator || '').trim().toUpperCase();
  if (op === '>' || op === '>=' || op === 'CROSSES_ABOVE') {
    return { direction: 'ABOVE', inclusive: op !== '>' };
  }
  if (op === '<' || op === '<=' || op === 'CROSSES_BELOW') {
    return { direction: 'BELOW', inclusive: op !== '<' };
  }
  return null;
}

function disabledDirectional() {
  return {
    enabled: false,
    upperLimit: null,
    lowerLimit: null,
    restrictedRange: null,
    direction: 'EITHER',
    inclusive: true,
  };
}

function buildConditionGroup(leaves, baseId, inheritedOperator) {
  const rules = [];
  leaves.forEach((leaf, index) => {
    const field = String(leaf.field || '').trim();
    const operator = String(leaf.operator || '').trim().toUpperCase();
    const category = FIELD_CATEGORY[field.toLowerCase()] || upper(leaf.category);
    if (!field || !VALID_OPERATORS.has(operator)) return;
    if (typeof leaf.value !== 'string' && typeof leaf.value !== 'number' && typeof leaf.value !== 'boolean') return;
    if (!VALID_CATEGORIES.has(category)) return;
    const node = {
      id: typeof leaf.id === 'string' && leaf.id.trim() ? leaf.id.trim() : `${baseId}-c${index + 1}`,
      field,
      operator,
      value: leaf.value,
      category,
    };
    if (typeof leaf.label === 'string') node.label = leaf.label;
    rules.push(node);
  });
  if (rules.length === 0) return null;
  const op = upper(inheritedOperator);
  return {
    id: `${baseId}-conditions`,
    operator: ['AND', 'OR', 'NOT'].includes(op) ? op : 'AND',
    rules,
  };
}

function extractTrigger(adjustment, baseId, riskPolicy) {
  const triggerGroup = adjustment && (adjustment.trigger || adjustment.conditions) ? adjustment.trigger || adjustment.conditions : null;
  const leaves = flattenRuleLeaves(triggerGroup);
  let deltaRule = null;
  let priceRule = null;
  const leftovers = [];
  for (const leaf of leaves) {
    const field = String(leaf.field || '').trim().toLowerCase();
    const opInfo = mapOperator(leaf.operator);
    const value = Number(leaf.value);
    if (field === 'delta' && opInfo && Number.isFinite(value) && deltaRule === null) {
      deltaRule = { ...opInfo, value };
      continue;
    }
    if (field === 'price' && opInfo && Number.isFinite(value) && priceRule === null) {
      priceRule = { ...opInfo, value };
      continue;
    }
    leftovers.push(leaf);
  }

  let delta = disabledDirectional();
  if (deltaRule) {
    delta = {
      enabled: true,
      upperLimit: deltaRule.direction === 'ABOVE' ? deltaRule.value : null,
      lowerLimit: deltaRule.direction === 'BELOW' ? deltaRule.value : null,
      restrictedRange: null,
      direction: deltaRule.direction,
      inclusive: deltaRule.inclusive,
    };
  } else if (leaves.length === 0) {
    const threshold = toFiniteNumber(
      riskPolicy && riskPolicy.adjustment ? riskPolicy.adjustment.deltaAdjustmentThreshold : 0,
      0,
    );
    if (threshold > 0) {
      delta = {
        enabled: true,
        upperLimit: threshold,
        lowerLimit: -threshold,
        restrictedRange: null,
        direction: 'EITHER',
        inclusive: true,
      };
    }
  }

  let price = disabledDirectional();
  if (priceRule) {
    price = {
      enabled: true,
      upperLimit: priceRule.direction === 'ABOVE' ? priceRule.value : null,
      lowerLimit: priceRule.direction === 'BELOW' ? priceRule.value : null,
      restrictedRange: null,
      direction: priceRule.direction,
      inclusive: priceRule.inclusive,
    };
  }

  let conditions = buildConditionGroup(leftovers, baseId, triggerGroup && triggerGroup.operator);
  if (!delta.enabled && !price.enabled && !conditions && leaves.length > 0) {
    conditions = buildConditionGroup(leaves, baseId, triggerGroup && triggerGroup.operator);
  }
  return {
    combine: 'AND',
    delta,
    price,
    conditions,
  };
}

function legAction(leg) {
  return upper(leg && leg.action);
}

function legSide(leg) {
  return upper(leg && leg.side);
}

function legStrikeMethod(leg) {
  return upper(leg && leg.strikeMethod);
}

function defaultSelection(method) {
  if (method === 'OTM') return { method: 'OTM', value: null, delta: null, distance: null };
  return { method: 'ATM', value: null, delta: null, distance: null };
}

function selectionFromLeg(leg, fallbackMethod) {
  const method = legStrikeMethod(leg);
  const distRaw = toFiniteNumber(leg && leg.strikeDistance, 0);
  const distance = distRaw > 0 ? distRaw : null;
  const fixedPrice = toFiniteNumber(leg && leg.fixedPrice, 0);
  const legDelta = toFiniteNumber(leg && leg.delta, 0);
  if (method === 'ATM') return { method: 'ATM', value: null, delta: null, distance: null };
  if (method === 'ITM' || method === 'OTM') return { method, value: null, delta: null, distance };
  if (method === 'DELTA' && legDelta !== 0 && Math.abs(legDelta) <= 1) {
    return { method: 'DELTA', value: null, delta: legDelta, distance: null };
  }
  if ((method === 'FIXED_PRICE' || method === 'FIXED') && fixedPrice > 0) {
    return { method: 'FIXED', value: fixedPrice, delta: null, distance: null };
  }
  if (method === 'STRIKE_DISTANCE' && distRaw > 0) {
    return { method: 'STRIKE_DISTANCE', value: null, delta: null, distance: distRaw };
  }
  return defaultSelection(fallbackMethod);
}

function strikeRank(leg) {
  const side = legSide(leg);
  const method = legStrikeMethod(leg);
  const dist = toFiniteNumber(leg && leg.strikeDistance, 0);
  if (method === 'FIXED_PRICE' || method === 'FIXED') {
    const value = toFiniteNumber(leg && leg.fixedPrice, NaN);
    if (Number.isFinite(value) && value > 0) return value;
  }
  if (side === 'PE') {
    if (method === 'ITM') return 100 + dist;
    if (method === 'ATM') return 0;
    if (method === 'OTM') return -100 - dist;
    return -dist;
  }
  if (method === 'ITM') return -100 - dist;
  if (method === 'ATM') return 0;
  if (method === 'OTM') return 100 + dist;
  return dist;
}

function selectTemplate(view) {
  const family = view.family;
  const name = String(view.name || '').toLowerCase();
  const optionLegs = view.legs.filter((leg) => ['CE', 'PE'].includes(legSide(leg)));

  if (family === 'RATIO_SPREAD' || /\bratio\b/.test(name) || /backspread/.test(name)) {
    return { type: 'RATIO_SPREAD_1_1' };
  }
  if (/\bbull\s+(call|put)\b/.test(name) || /bull spread/.test(name)) {
    return { type: 'BULL_SPREAD' };
  }
  if (/\bbear\s+(put|call)\b/.test(name) || /bear spread/.test(name)) {
    return { type: 'BEAR_SPREAD' };
  }

  const excludedStructural = /calendar|diagonal|butterfly|condor|\bfly\b|lizard|box|strangle|straddle|protective|ratio|backspread/.test(name);
  if (
    (family === 'CUSTOM' || family === '') &&
    !excludedStructural &&
    view.legs.length === 2 &&
    optionLegs.length === 2 &&
    legSide(optionLegs[0]) === legSide(optionLegs[1]) &&
    ['BUY', 'SELL'].includes(legAction(optionLegs[0])) &&
    ['BUY', 'SELL'].includes(legAction(optionLegs[1])) &&
    legAction(optionLegs[0]) !== legAction(optionLegs[1])
  ) {
    const side = legSide(optionLegs[0]);
    const buyLeg = legAction(optionLegs[0]) === 'BUY' ? optionLegs[0] : optionLegs[1];
    const sellLeg = legAction(optionLegs[0]) === 'SELL' ? optionLegs[0] : optionLegs[1];
    const buyRank = strikeRank(buyLeg);
    const sellRank = strikeRank(sellLeg);
    if (side === 'CE') {
      return { type: buyRank <= sellRank ? 'BULL_SPREAD' : 'BEAR_SPREAD' };
    }
    if (side === 'PE') {
      return { type: buyRank >= sellRank ? 'BEAR_SPREAD' : 'BULL_SPREAD' };
    }
  }

  const longVolFamily = family === 'LONG_STRADDLE' || family === 'LONG_STRANGLE';
  const longVolName = /long straddle|long strangle|volatility long|momentum option buying|momentum breakout/.test(name);
  const allOptionBuys =
    optionLegs.length > 0 &&
    optionLegs.length === view.legs.length &&
    optionLegs.every((leg) => legAction(leg) === 'BUY');
  const longStrangleOrStraddleBuys =
    allOptionBuys &&
    optionLegs.length >= 2 &&
    optionLegs.some((leg) => legSide(leg) === 'CE') &&
    optionLegs.some((leg) => legSide(leg) === 'PE');
  if (longVolFamily || longVolName || longStrangleOrStraddleBuys) {
    return { type: 'STRADDLE_BUY' };
  }

  return { type: 'SYNTHETIC_STRANGLE_SELL' };
}

function buildTemplate(type, view) {
  const optionLegs = view.legs.filter((leg) => ['CE', 'PE'].includes(legSide(leg)));
  const expirySelection = { mode: 'STRATEGY_LEG', expiry: null };
  const base = { lots: 1, quantityMultiplier: 1, maxQuantity: 1 };
  const name = String(view.name || '').toLowerCase();
  const strangleHint = /strangle/.test(name) || view.family === 'SHORT_STRANGLE' || view.family === 'LONG_STRANGLE';

  if (type === 'STRADDLE_BUY') {
    const leg =
      optionLegs.find((item) => legSide(item) === 'CE' && legAction(item) === 'BUY') ||
      optionLegs.find((item) => legAction(item) === 'BUY') ||
      optionLegs[0] ||
      null;
    const methodHint = strangleHint ? 'OTM' : 'ATM';
    const strikeSelection = leg ? selectionFromLeg(leg, methodHint) : defaultSelection(methodHint);
    return { type, params: { strikeSelection, expirySelection, ...base } };
  }

  if (type === 'SYNTHETIC_STRANGLE_BUY' || type === 'SYNTHETIC_STRANGLE_SELL') {
    const action = type === 'SYNTHETIC_STRANGLE_BUY' ? 'BUY' : 'SELL';
    const callLeg =
      optionLegs.find((item) => legSide(item) === 'CE' && legAction(item) === action) ||
      optionLegs.find((item) => legSide(item) === 'CE') ||
      null;
    const putLeg =
      optionLegs.find((item) => legSide(item) === 'PE' && legAction(item) === action) ||
      optionLegs.find((item) => legSide(item) === 'PE') ||
      null;
    const methodHint = strangleHint ? 'OTM' : 'ATM';
    const callStrikeSelection = callLeg ? selectionFromLeg(callLeg, methodHint) : defaultSelection(methodHint);
    const putStrikeSelection = putLeg ? selectionFromLeg(putLeg, methodHint) : defaultSelection(methodHint);
    return {
      type,
      params: { callStrikeSelection, putStrikeSelection, expirySelection, ...base },
    };
  }

  if (type === 'BULL_SPREAD' || type === 'BEAR_SPREAD') {
    const preferredType = type === 'BULL_SPREAD' ? 'CE' : 'PE';
    const buyLeg =
      optionLegs.find((item) => legAction(item) === 'BUY' && legSide(item) === preferredType) ||
      optionLegs.find((item) => legAction(item) === 'BUY') ||
      null;
    const sellLeg =
      optionLegs.find((item) => legAction(item) === 'SELL' && legSide(item) === preferredType) ||
      optionLegs.find((item) => legAction(item) === 'SELL') ||
      null;
    let longStrikeSelection = buyLeg ? selectionFromLeg(buyLeg, 'ATM') : defaultSelection('ATM');
    if (longStrikeSelection.method === 'ITM') longStrikeSelection = defaultSelection('ATM');
    const shortStrikeSelection = sellLeg ? selectionFromLeg(sellLeg, 'OTM') : defaultSelection('OTM');
    return {
      type,
      params: { longStrikeSelection, shortStrikeSelection, expirySelection, ...base },
    };
  }

  // RATIO_SPREAD_1_1 — 2..4 legs, equal ratios (1), mirroring strategy option legs
  let ratioLegs = optionLegs.slice(0, 4).map((leg) => ({
    side: legAction(leg) === 'SELL' ? 'SELL' : 'BUY',
    optionType: legSide(leg) === 'PE' ? 'PE' : 'CE',
    strikeSelection: selectionFromLeg(leg, 'ATM'),
    expirySelection: { mode: 'STRATEGY_LEG', expiry: null },
    ratio: 1,
  }));
  while (ratioLegs.length < 2) {
    ratioLegs.push({
      side: ratioLegs.length === 0 ? 'BUY' : 'SELL',
      optionType: ratioLegs.length === 0 ? 'CE' : 'PE',
      strikeSelection: defaultSelection('ATM'),
      expirySelection: { mode: 'STRATEGY_LEG', expiry: null },
      ratio: 1,
    });
  }
  return {
    type: 'RATIO_SPREAD_1_1',
    params: { legs: ratioLegs, expirySelection, ...base },
  };
}

function buildStage(adjustment, index, view, riskPolicy) {
  const stageId = `stage-${index + 1}`;
  const rawName = adjustment && typeof adjustment.name === 'string' ? adjustment.name.trim() : '';
  const name = rawName || `Stage ${index + 1}`;
  const trigger = extractTrigger(adjustment, stageId, riskPolicy);
  const templateChoice = selectTemplate(view);
  const template = buildTemplate(templateChoice.type, view);
  const hasTriggerSource = trigger.delta.enabled || trigger.price.enabled || trigger.conditions !== null;
  return {
    stageId,
    name,
    priority: index + 1,
    enabled: hasTriggerSource,
    trigger,
    template,
    dependencies: {
      requireExistingPosition: true,
      minAvailableMargin: 0,
      maxOpenPositions: 0,
      maxCeExposure: 0,
      maxPeExposure: 0,
      minAvailableQuantity: 0,
      requireExpiryStrikeValid: true,
      requirePreviousStageCompleted: true,
      requireRmsApproval: true,
      requireNoPendingOrders: true,
      minLoss: 0,
      maxLoss: 0,
    },
    orderConstraints: {
      orderType: 'MARKET',
      limitPrice: null,
      maxPrice: null,
      minPrice: null,
      maxSlippagePercent: 0,
      priority: 'NORMAL',
    },
    recovery: {
      afterCompletion: {
        delta: { upperLimit: null, lowerLimit: null, restrictedRange: null },
        price: { upperLimit: null, lowerLimit: null, restrictedRange: null },
      },
      cooldownSeconds: 60,
      maxConsecutiveAdjustments: 1,
      completionCriteria: 'ALL_ORDERS_FILLED',
      recheckTrigger: true,
      recheckAfterSeconds: 0,
      resetConditions: null,
    },
  };
}

function deriveDeltaThresholdFromLegacy(adjustments) {
  for (const adjustment of adjustments) {
    const triggerGroup =
      adjustment && (adjustment.trigger || adjustment.conditions)
        ? adjustment.trigger || adjustment.conditions
        : null;
    for (const leaf of flattenRuleLeaves(triggerGroup)) {
      if (String(leaf.field || '').trim().toLowerCase() !== 'delta') continue;
      if (!mapOperator(leaf.operator)) continue;
      const value = Math.abs(Number(leaf.value));
      if (Number.isFinite(value) && value > 0) return value;
    }
  }
  return 0.2;
}

function deriveAdjustmentLossThreshold(riskPolicy) {
  const stop =
    riskPolicy && riskPolicy.stopLoss && typeof riskPolicy.stopLoss === 'object' ? riskPolicy.stopLoss : {};
  const maxLossAmount = toFiniteNumber(stop.maxLossAmount, 0);
  if (maxLossAmount > 0) return maxLossAmount / 2;
  const pnlMagnitude = Math.abs(toFiniteNumber(stop.pnlThreshold, 0));
  if (pnlMagnitude > 0) return pnlMagnitude / 2;
  return 1000;
}

function defaultAdjustmentPolicy() {
  return {
    enabled: false,
    permittedAdjustmentTypes: [],
    activationConditions: null,
    prohibitedConditions: null,
    adjustmentLossThreshold: 0,
    permittedLossRange: { minLoss: 0, maxLoss: 0 },
    maxAdjustmentCount: 0,
    deltaAdjustmentThreshold: 0,
    maxDeltaExposure: 0,
    maxExposureAfterAdjustment: { maxDeltaExposure: 0, maxNotional: 0 },
    postAdjustmentRiskValidation: true,
  };
}

function applyTemplateTypesToRiskPolicy(riskPolicy, templateTypes, options = {}) {
  if (!riskPolicy || typeof riskPolicy !== 'object' || Array.isArray(riskPolicy)) return riskPolicy;
  const cloned = cloneJson(riskPolicy);
  const hasAdjustment =
    cloned.adjustment && typeof cloned.adjustment === 'object' && !Array.isArray(cloned.adjustment);
  const adjustment = hasAdjustment ? cloned.adjustment : defaultAdjustmentPolicy();
  const wasEnabled = adjustment.enabled === true;
  if (!wasEnabled && options.enable !== true) return cloned;
  adjustment.enabled = true;

  const existing = Array.isArray(adjustment.permittedAdjustmentTypes)
    ? adjustment.permittedAdjustmentTypes.filter((item) => typeof item === 'string')
    : [];
  const seen = new Set(existing.map((item) => item.trim().toLowerCase()));
  for (const type of templateTypes) {
    if (!seen.has(type.toLowerCase())) {
      existing.push(type);
      seen.add(type.toLowerCase());
    }
  }
  adjustment.permittedAdjustmentTypes = existing;

  if (!wasEnabled && options.fillConservativeDefaults === true) {
    const legacyEnabledCount = Math.max(0, Math.floor(toFiniteNumber(options.legacyEnabledCount, 0)));
    const lossThreshold = deriveAdjustmentLossThreshold(riskPolicy);
    const portfolioRules =
      options.portfolioRules && typeof options.portfolioRules === 'object' ? options.portfolioRules : {};
    const portfolioMaxDelta = Math.abs(toFiniteNumber(portfolioRules.maxDelta, 0));
    const maxDeltaExposure =
      portfolioMaxDelta > 0
        ? portfolioMaxDelta
        : Math.max(0, toFiniteNumber(adjustment.maxDeltaExposure, 0));
    const maxNotional = Math.max(0, toFiniteNumber(portfolioRules.maxCapital, 0));
    adjustment.adjustmentLossThreshold = lossThreshold;
    adjustment.permittedLossRange = { minLoss: 0, maxLoss: lossThreshold };
    adjustment.maxAdjustmentCount = Math.min(3, Math.max(1, legacyEnabledCount));
    adjustment.deltaAdjustmentThreshold = deriveDeltaThresholdFromLegacy(options.legacyAdjustments || []);
    adjustment.maxDeltaExposure = maxDeltaExposure;
    adjustment.maxExposureAfterAdjustment = {
      maxDeltaExposure,
      maxNotional,
    };
    adjustment.postAdjustmentRiskValidation = true;
  } else if (
    typeof adjustment.maxAdjustmentCount !== 'number' ||
    !Number.isInteger(adjustment.maxAdjustmentCount) ||
    adjustment.maxAdjustmentCount < 1
  ) {
    adjustment.maxAdjustmentCount = 1;
  }
  cloned.adjustment = adjustment;
  return cloned;
}

function deriveKavachAdjustmentPlan(strategy) {
  const view = buildStrategyView(strategy);
  const riskPolicy = view.riskPolicy;
  const policyEnabled = Boolean(riskPolicy && riskPolicy.adjustment && riskPolicy.adjustment.enabled === true);
  const sortedLegacyAdjustments = view.adjustments
    .map((adjustment, index) => ({ adjustment, index }))
    .filter(({ adjustment }) => adjustment && adjustment.enabled !== false)
    .sort((a, b) => {
      const pa = toFiniteNumber(a.adjustment.priority, a.index + 1);
      const pb = toFiniteNumber(b.adjustment.priority, b.index + 1);
      return pa - pb || a.index - b.index;
    })
    .map(({ adjustment }) => adjustment);
  const legacyEnabledCount = sortedLegacyAdjustments.length;
  const legacyAdjustments = sortedLegacyAdjustments.slice(0, 3);

  let stages = [];
  let adjustmentRulesEnabled = legacyAdjustments.length > 0;
  if (adjustmentRulesEnabled) {
    stages = legacyAdjustments.map((adjustment, index) => buildStage(adjustment, index, view, riskPolicy));
    const enabledStages = stages.filter((stage) => stage.enabled);
    if (enabledStages.length === 0) {
      adjustmentRulesEnabled = false;
      stages = [];
    } else {
      stages = enabledStages;
    }
  }

  const templateTypes = [];
  for (const stage of stages) {
    if (stage.enabled && stage.template && !templateTypes.includes(stage.template.type)) {
      templateTypes.push(stage.template.type);
    }
  }

  const adjustmentPlan = {
    version: '1.0',
    configVersion: 1,
    underlying: deriveUnderlying(view),
    expiryType: deriveExpiryType(view),
    tradingSession: deriveTradingSession(view),
    kavachMonitoringEnabled: true,
    adjustmentRulesEnabled,
    monitoring: {
      intervalMs: 1000,
      dataSource: 'TALKDELTA',
      portfolioName: null,
    },
    stages,
  };

  const updatedRiskPolicy = adjustmentRulesEnabled
    ? applyTemplateTypesToRiskPolicy(riskPolicy, templateTypes, {
        enable: true,
        fillConservativeDefaults: !policyEnabled,
        legacyEnabledCount,
        legacyAdjustments: sortedLegacyAdjustments,
        portfolioRules: view.portfolioRules,
      })
    : riskPolicy;

  return {
    adjustmentPlan,
    riskPolicy: updatedRiskPolicy,
    templateTypes,
    legacyAdjustmentCount: legacyEnabledCount,
    warnings: [],
  };
}

module.exports = {
  ADJUSTMENT_PERMITTED_TYPES,
  FIELD_CATEGORY,
  deriveKavachAdjustmentPlan,
  selectTemplate,
  applyTemplateTypesToRiskPolicy,
  canonicalizeForCompare,
  stableJson,
  cloneJson,
};
