/**
 * Reads a value out of a provider response by a dot path such as
 * `data.strategies.0.strategyId`. There is no expression evaluation: an operator
 * cannot inject code into a stored path, and a missing path returns `undefined`
 * so the caller can fail loudly instead of guessing.
 */
export function dotGet(source: unknown, path: string | undefined | null): unknown {
  if (!path) return undefined;
  const segments = path.split('.').filter((segment) => segment.length > 0);
  let current: unknown = source;

  for (const segment of segments) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0 || index >= current.length) return undefined;
      current = current[index];
      continue;
    }
    if (typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[segment];
  }

  return current;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function asArray(value: unknown): unknown[] | null {
  return Array.isArray(value) ? value : null;
}

/** Trimmed string or null (an empty provider value is treated as absent). */
export function asString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

export function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

export function asDate(value: unknown): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

/**
 * Boolean coercion that does not treat the string "false" as true. Provider
 * payloads commonly encode flags as 0/1 or "Y"/"N"; anything unrecognised falls
 * back to `fallback` rather than flipping a tradability flag silently.
 */
export function asBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1 ? true : value === 0 ? false : fallback;
  if (typeof value === 'string') {
    const normalised = value.trim().toLowerCase();
    if (['true', '1', 'yes', 'y'].includes(normalised)) return true;
    if (['false', '0', 'no', 'n'].includes(normalised)) return false;
  }
  return fallback;
}
