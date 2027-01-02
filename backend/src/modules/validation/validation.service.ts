import { Injectable } from '@nestjs/common';

interface ValidationCheck {
  field: string;
  label: string;
  step: string;
  severity: 'ERROR' | 'WARNING' | 'SUGGESTION';
  check: (data: any) => boolean;
}

const hasArray = (v: any) => Array.isArray(v) && v.length > 0;

/**
 * Supports both the builder payload (`info`, `legs`, `strike`, `hedge`, …)
 * and the persisted `Strategy` shape (`name`, `family`, `strikeConfig`, …).
 */
const checks: ValidationCheck[] = [
  { field: 'name', label: 'Strategy Name', step: 'Info', severity: 'ERROR', check: (d) => Boolean(d?.name ?? d?.info?.name) },
  { field: 'family', label: 'Strategy Family', step: 'Info', severity: 'ERROR', check: (d) => Boolean(d?.family ?? d?.info?.family) },
  { field: 'legs', label: 'Strategy Legs', step: 'Legs', severity: 'ERROR', check: (d) => hasArray(d?.legs) },
  { field: 'market', label: 'Market Selection', step: 'Market', severity: 'WARNING', check: (d) => hasArray(d?.marketSelection?.indices) || Boolean(d?.market?.indices) || Boolean(d?.info?.market) },
  { field: 'entry', label: 'Entry Rules', step: 'Entry', severity: 'WARNING', check: (d) => hasArray(d?.entryRules?.groups) || hasArray(d?.entryRules?.rules) },
  { field: 'strike', label: 'Strike Selection', step: 'Strike', severity: 'WARNING', check: (d) => Boolean(d?.strikeConfig?.type ?? d?.strike?.type) || hasArray(d?.legs) },
  { field: 'hedge', label: 'Hedge', step: 'Hedge', severity: 'WARNING', check: (d) => Boolean(d?.hedgeConfig?.type ?? d?.hedge?.type) },
  { field: 'exit', label: 'Exit Rules', step: 'Exit', severity: 'WARNING', check: (d) => Boolean(d?.exitConfig?.type ?? d?.exit?.type) },
  { field: 'position', label: 'Position Sizing', step: 'Position', severity: 'SUGGESTION', check: (d) => Boolean(d?.positionSizing?.value ?? d?.position?.baseSize) },
  { field: 'stoploss', label: 'Stop Loss', step: 'Risk', severity: 'SUGGESTION', check: (d) => Boolean(d?.stopLossConfig?.type ?? d?.stopLoss?.type) },
  { field: 'portfolio', label: 'Portfolio Rules', step: 'Portfolio', severity: 'SUGGESTION', check: (d) => Boolean(d?.portfolioRules?.maxCapital ?? d?.portfolio?.maxMargin) },
];

@Injectable()
export class ValidationService {
  validate(strategy: any) {
    const errors: any[] = [];
    const warnings: any[] = [];
    const suggestions: any[] = [];

    for (const check of checks) {
      let ok = false;
      try {
        ok = check.check(strategy);
      } catch {
        ok = false;
      }
      if (ok) continue;
      const entry = { field: check.field, message: `${check.label} is not configured`, step: check.step, severity: check.severity };
      if (check.severity === 'ERROR') errors.push(entry);
      else if (check.severity === 'WARNING') warnings.push(entry);
      else suggestions.push(entry);
    }

    if (Array.isArray(strategy?.adjustments) && strategy.adjustments.length > 3) {
      warnings.push({
        field: 'adjustments',
        message: `${strategy.adjustments.length} adjustments configured. Check execution order.`,
        severity: 'WARNING',
      });
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      suggestions,
      ready: errors.length === 0,
      summary: {
        total: errors.length + warnings.length + suggestions.length,
        errors: errors.length,
        warnings: warnings.length,
        suggestions: suggestions.length,
      },
    };
  }
}
