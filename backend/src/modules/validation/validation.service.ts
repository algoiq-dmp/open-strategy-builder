import { Injectable } from '@nestjs/common';

interface ValidationCheck {
  field: string;
  label: string;
  step: string;
  check: (data: any) => boolean;
}

const checks: ValidationCheck[] = [
  { field: 'name', label: 'Strategy Name', step: 'Info', check: (d) => d?.info?.name?.length > 0 },
  { field: 'market', label: 'Market Selection', step: 'Market', check: (d) => d?.marketSelection?.indices?.length > 0 },
  { field: 'eligibility', label: 'Market Eligibility', step: 'Eligibility', check: (d) => d?.eligibility?.some((r: any) => r.enabled) },
  { field: 'entry', label: 'Entry Rules', step: 'Entry', check: (d) => d?.entryRules?.groups?.[0]?.rules?.length > 0 },
  { field: 'position', label: 'Position Sizing', step: 'Position', check: (d) => d?.positionSizing?.value > 0 },
  { field: 'stoploss', label: 'Stop Loss', step: 'Stop Loss', check: (d) => d?.stopLossConfig?.enabled },
  { field: 'exit', label: 'Exit Rules', step: 'Exit', check: (d) => d?.exitConfig?.enabled },
  { field: 'portfolio', label: 'Portfolio Rules', step: 'Portfolio', check: (d) => d?.portfolioRules?.maxCapital > 0 },
];

@Injectable()
export class ValidationService {
  validate(strategy: any) {
    const errors: any[] = [];
    const warnings: any[] = [];
    const suggestions: any[] = [];

    for (const check of checks) {
      if (!check.check(strategy)) {
        errors.push({ field: check.field, message: `${check.label} is not configured`, step: check.step, severity: 'ERROR' });
      }
    }

    if (strategy?.adjustments?.length > 3) {
      warnings.push({ field: 'adjustments', message: `${strategy.adjustments.length} adjustments configured. Check execution order.`, severity: 'WARNING' });
    }

    if (!errors.some((e) => e.field === 'stoploss')) {
      suggestions.push({ field: 'stoploss', message: 'Consider adding an emergency stop loss', severity: 'SUGGESTION' });
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      suggestions,
      ready: errors.length === 0 && warnings.length <= 2,
      summary: {
        total: errors.length + warnings.length + suggestions.length,
        errors: errors.length,
        warnings: warnings.length,
        suggestions: suggestions.length,
      },
    };
  }
}
