import { BadRequestException } from '@nestjs/common';

export interface ClampedIntOptions {
  name: string;
  defaultValue: number;
  min?: number;
  max?: number;
}

/**
 * Sprint 6: strict integer query parsing. Rejects NaN/Infinity/decimals/
 * non-numeric garbage explicitly (400 INVALID_QUERY) and clamps valid values
 * to the endpoint bounds instead of silently falling back to defaults.
 */
export function parseClampedInt(value: unknown, options: ClampedIntOptions): number {
  const { name, defaultValue, min = 0, max = Number.MAX_SAFE_INTEGER } = options;
  if (value === undefined || value === null || value === '') return defaultValue;
  if (Array.isArray(value)) {
    throw new BadRequestException({ code: 'INVALID_QUERY', message: `${name} must be a single finite integer` });
  }
  let num: number;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      throw new BadRequestException({ code: 'INVALID_QUERY', message: `${name} must be a finite integer` });
    }
    num = value;
  } else {
    const raw = String(value).trim();
    if (!/^[+-]?\d+$/.test(raw)) {
      throw new BadRequestException({ code: 'INVALID_QUERY', message: `${name} must be a finite integer` });
    }
    num = Number(raw);
  }
  if (!Number.isFinite(num)) {
    throw new BadRequestException({ code: 'INVALID_QUERY', message: `${name} must be a finite integer` });
  }
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

/**
 * Strict optional date query (`YYYY-MM-DD`). Rejects malformed or impossible
 * calendar dates explicitly instead of passing arbitrary strings to the DB.
 */
export function parseOptionalDateQuery(value: unknown, name = 'date'): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (Array.isArray(value)) {
    throw new BadRequestException({ code: 'INVALID_QUERY', message: `${name} must be a single YYYY-MM-DD date` });
  }
  const raw = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new BadRequestException({ code: 'INVALID_QUERY', message: `${name} must be a YYYY-MM-DD date` });
  }
  const parsed = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== raw) {
    throw new BadRequestException({ code: 'INVALID_QUERY', message: `${name} is not a valid calendar date` });
  }
  return raw;
}
