import { createHash } from 'crypto';

/**
 * Deterministic JSON + SHA-256 helpers shared by the canonical strategy
 * exporter, strategy sync and the Kavach adjustmentPlan validator.
 *
 * `canonicalJson` sorts object keys (ordinal) and omits insignificant
 * whitespace. Kuber Alpha's ControlPlaneHashing uses the same rules.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'null';
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => canonicalJson(item === undefined ? null : item)).join(',') + ']';
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort();
    return '{' + keys.map((key) => JSON.stringify(key) + ':' + canonicalJson(record[key])).join(',') + '}';
  }
  return 'null';
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function canonicalSnapshotHash(definition: Record<string, any>): string {
  return `sha256:${sha256Hex(canonicalJson(definition))}`;
}
