/**
 * D-U11 strategy riskPolicy derivation helper.
 *
 * Builds a per-strategy `riskPolicy` from the strategy's existing stop loss,
 * target, capital limits and adjustment rules. This is a conservative starting
 * point for backtesting/risk review, not a claim that the thresholds are
 * optimal:
 *
 *   final stop loss : maxLossAmount from the currency stop-loss value
 *                     (or emergency stop for non-currency stops such as ATR/GAMMA),
 *                     maxLossPercent from portfolio.circuitBreaker,
 *                     pnlThreshold = -maxLossAmount.
 *   adjustment      : enabled when the strategy has at least one adjustment
 *                     action supported by the generic canonical runtime
 *                     (EXIT_ALL/CLOSE_ALL/SQUAREOFF/TIGHTEN_STOP) OR an
 *                     enabled Kavach adjustment-plan stage template;
 *                     permitted types = supported legacy actions first, then
 *                     enabled adjustment-plan stage template types (required
 *                     by validateRiskPolicyConsistency);
 *                     maxAdjustmentCount = sum of supported legacy
 *                     maxExecutions when present, otherwise count of enabled
 *                     adjustment-plan stages;
 *                     deltaAdjustmentThreshold = |enabled plan stage delta
 *                     limit| or |strike.delta| when strike.type=DELTA (else 0);
 *                     adjustmentLossThreshold = 50% of final maxLossAmount;
 *                     permittedLossRange = [0, adjustmentLossThreshold];
 *                     maxDeltaExposure = |portfolioRules.maxDelta|;
 *                     maxExposureAfterAdjustment = same delta + maxCapital.
 *
 * Unsupported legacy adjustment actions (e.g. ROLL_LEG, SHIFT_ATM) are not
 * permitted by the generic runtime and are therefore fail-closed (not listed);
 * if no legacy action or plan stage is permitted, adjustment policy is disabled.
 */

const SUPPORTED_RUNTIME_ADJUSTMENT_ACTIONS = new Set([
  'EXIT_ALL',
  'CLOSE_ALL',
  'SQUAREOFF',
  'TIGHTEN_STOP',
]);

const CURRENCY_STOP_TYPES = new Set([
  'COMBINED_PREMIUM',
  'LEG_PREMIUM',
  'PREMIUM',
  'PORTFOLIO',
]);

function toFiniteNumber(value, fallback = 0) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const FIELD_CATEGORY = {
  price: 'PRICE', open: 'PRICE', high: 'PRICE', low: 'PRICE', close: 'PRICE',
  time: 'TIME', day_of_week: 'TIME', days_to_expiry: 'TIME',
  option_premium: 'PREMIUM', premium_pct: 'PREMIUM', iv_percentile: 'PREMIUM',
  delta: 'GREEKS', gamma: 'GREEKS', theta: 'GREEKS', vega: 'GREEKS',
  rsi: 'INDICATOR', ema: 'INDICATOR', sma: 'INDICATOR', macd: 'INDICATOR',
  bb_upper: 'INDICATOR', bb_lower: 'INDICATOR',
  iv: 'VOLATILITY', hv: 'VOLATILITY', iv_hv_ratio: 'VOLATILITY', atr: 'VOLATILITY',
};

function normalizeRuleGroupCategories(group) {
  if (!group || typeof group !== 'object') return null;
  const out = { ...group };
  if (Array.isArray(group.rules)) {
    out.rules = group.rules.map((rule) => {
      if (rule && typeof rule === 'object' && Array.isArray(rule.rules)) {
        return normalizeRuleGroupCategories(rule);
      }
      if (rule && typeof rule === 'object' && FIELD_CATEGORY[rule.field]) {
        return { ...rule, category: FIELD_CATEGORY[rule.field] };
      }
      return rule;
    });
  }
  return out;
}

function hasRuleNodes(group) {
  if (!group || typeof group !== 'object' || !Array.isArray(group.rules)) return false;
  return group.rules.some((rule) => {
    if (!rule || typeof rule !== 'object') return false;
    return Array.isArray(rule.rules) ? hasRuleNodes(rule) : true;
  });
}

function deriveRiskPolicyFromStrategy(strategy) {
  const stopLoss = strategy.stopLossConfig || strategy.stopLoss || {};
  const portfolio = strategy.portfolioRules || strategy.portfolio || {};
  const adjustments = Array.isArray(strategy.adjustments) ? strategy.adjustments : [];

  const stopType = String(stopLoss.type || '').trim().toUpperCase();
  const stopValue = toFiniteNumber(stopLoss.value, 0);
  const emergencyStop = toFiniteNumber(stopLoss.emergencyStop, 0);
  const stopEnabled = stopLoss.enabled !== false && (stopValue > 0 || emergencyStop > 0);
  const maxLossAmount = Math.round(
    CURRENCY_STOP_TYPES.has(stopType) && stopValue > 0
      ? stopValue
      : emergencyStop > 0
        ? emergencyStop
        : stopValue,
  );
  const circuitBreaker = toFiniteNumber(portfolio.circuitBreaker, 0);
  const maxLossPercent =
    circuitBreaker > 0 && circuitBreaker <= 100 ? circuitBreaker : 0;

  const enabledAdjustments = adjustments.filter((adj) => adj && adj.enabled !== false);
  const permittedActions = [];
  let legacyMaxAdjustmentCount = 0;
  for (const adj of enabledAdjustments) {
    const action = String(adj.action || '').trim().toUpperCase();
    if (!SUPPORTED_RUNTIME_ADJUSTMENT_ACTIONS.has(action)) continue;
    if (!permittedActions.includes(action)) permittedActions.push(action);
    legacyMaxAdjustmentCount += Math.max(1, Math.round(toFiniteNumber(adj.maxExecutions, 1)));
  }

  // Kavach adjustment-plan stages carry their own template vocabulary
  // (BULL_SPREAD, SYNTHETIC_STRANGLE_SELL, ...). validateRiskPolicyConsistency
  // requires every enabled stage template type to be permitted, so plan types
  // must be calibrated into permittedAdjustmentTypes alongside the legacy
  // runtime actions (otherwise canonical validation fails).
  const plan = strategy.adjustmentPlan && typeof strategy.adjustmentPlan === 'object' ? strategy.adjustmentPlan : null;
  const planStages = plan && plan.adjustmentRulesEnabled !== false && Array.isArray(plan.stages)
    ? plan.stages.filter((stage) => stage && stage.enabled !== false)
    : [];
  const planTypes = [];
  let planDeltaThreshold = 0;
  let planStageCount = 0;
  for (const stage of planStages) {
    const templateType = String(stage.template?.type || '').trim().toUpperCase();
    if (templateType) {
      if (!permittedActions.includes(templateType)) permittedActions.push(templateType);
      planStageCount += 1;
    }
    const delta = stage.trigger?.delta;
    if (delta && delta.enabled !== false && planDeltaThreshold === 0) {
      for (const candidate of [delta.upperLimit, delta.lowerLimit]) {
        const abs = Math.abs(toFiniteNumber(candidate, 0));
        if (abs > 0) {
          planDeltaThreshold = abs;
          break;
        }
      }
      if (planDeltaThreshold === 0 && Array.isArray(delta.restrictedRange)) {
        for (const candidate of delta.restrictedRange) {
          const abs = Math.abs(toFiniteNumber(candidate, 0));
          if (abs > 0) {
            planDeltaThreshold = abs;
            break;
          }
        }
      }
    }
  }
  const adjustmentEnabled = permittedActions.length > 0
    && (legacyMaxAdjustmentCount >= 1 || planStageCount >= 1);
  const maxAdjustmentCount = adjustmentEnabled
    ? (legacyMaxAdjustmentCount >= 1 ? legacyMaxAdjustmentCount : planStageCount)
    : 0;
  const strike = strategy.strikeConfig || strategy.strike || {};
  const strikeDeltaThreshold = String(strike.type || '').toUpperCase() === 'DELTA'
    ? Math.abs(toFiniteNumber(strike.delta, 0))
    : 0;
  const deltaAdjustmentThreshold = adjustmentEnabled
    ? (planDeltaThreshold > 0 ? planDeltaThreshold : strikeDeltaThreshold)
    : 0;
  const adjustmentLossThreshold = adjustmentEnabled
    ? Math.max(1, Math.floor(maxLossAmount * 0.5))
    : 0;
  const maxDeltaRaw = Math.abs(toFiniteNumber(portfolio.maxDelta, 0));
  const maxDeltaExposure = adjustmentEnabled && maxDeltaRaw > 0 ? maxDeltaRaw : 0;
  const maxCapital = Math.max(
    toFiniteNumber(portfolio.maxCapital, 0),
    toFiniteNumber(portfolio.maxMargin, 0),
  );
  const maxNotional = adjustmentEnabled && maxCapital > 0 ? maxCapital : 0;

  return {
    version: '1.0',
    stopLoss: {
      enabled: stopEnabled,
      maxLossAmount,
      maxLossPercent,
      pnlThreshold: maxLossAmount > 0 ? -maxLossAmount : 0,
      triggerConditions: hasRuleNodes(stopLoss.conditionalStop)
        ? normalizeRuleGroupCategories(stopLoss.conditionalStop)
        : null,
      priority: 'FINAL',
      exitAllPositions: true,
      requireExitConfirmation: true,
      exitConfirmationTimeoutSeconds: 30,
      exitFailurePolicy: 'RETRY_RECONCILE',
      safeExitPolicy: 'CANCEL_PENDING_ADJUSTMENT_ORDERS',
    },
    adjustment: {
      enabled: adjustmentEnabled,
      permittedAdjustmentTypes: permittedActions,
      activationConditions: null,
      prohibitedConditions: null,
      adjustmentLossThreshold,
      permittedLossRange: {
        minLoss: 0,
        maxLoss: adjustmentLossThreshold,
      },
      maxAdjustmentCount,
      deltaAdjustmentThreshold,
      maxDeltaExposure,
      maxExposureAfterAdjustment: {
        maxDeltaExposure,
        maxNotional,
      },
      postAdjustmentRiskValidation: true,
    },
  };
}

module.exports = {
  SUPPORTED_RUNTIME_ADJUSTMENT_ACTIONS,
  deriveRiskPolicyFromStrategy,
};
