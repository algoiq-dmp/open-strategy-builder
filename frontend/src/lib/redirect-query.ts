export type SearchParamsRecord = Record<string, string | string[] | undefined>;

/**
 * Build a redirect target while preserving existing query parameters and
 * applying explicit overrides (used by legacy redirect routes).
 */
export function buildRedirectTarget(
  path: string,
  searchParams?: SearchParamsRecord,
  overrides?: Record<string, string | undefined>,
): string {
  const params = new URLSearchParams();
  if (searchParams) {
    for (const [key, value] of Object.entries(searchParams)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) value.forEach((item) => params.append(key, item));
      else params.set(key, value);
    }
  }
  if (overrides) {
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined) params.delete(key);
      else params.set(key, value);
    }
  }
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
