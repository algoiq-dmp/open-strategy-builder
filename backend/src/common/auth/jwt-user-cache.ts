/**
 * Short-TTL bounded user cache for JwtStrategy.validate (Sprint 3).
 *
 * Authentication still checks tokenVersion/isActive from the cached snapshot;
 * logout / tokenVersion changes / user update / deactivation / deletion call
 * invalidateJwtUserCache so revoked tokens continue to receive 401 immediately.
 */
export interface CachedAuthUser {
  id: string;
  email: string;
  role: string;
  name: string;
  isActive: boolean;
  tokenVersion: number;
}

interface CacheEntry {
  user: CachedAuthUser;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 5000;
const DEFAULT_MAX_ENTRIES = 1000;

const cache = new Map<string, CacheEntry>();
let hits = 0;
let misses = 0;

function ttlMs(): number {
  const raw = Number(process.env.JWT_USER_CACHE_TTL_MS);
  return Number.isFinite(raw) && raw > 0 ? Math.min(60000, Math.trunc(raw)) : DEFAULT_TTL_MS;
}

function maxEntries(): number {
  const raw = Number(process.env.JWT_USER_CACHE_MAX_ENTRIES);
  return Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : DEFAULT_MAX_ENTRIES;
}

export function getCachedJwtUser(userId: string): CachedAuthUser | null {
  if (!userId) return null;
  const entry = cache.get(userId);
  if (!entry) {
    misses += 1;
    return null;
  }
  if (entry.expiresAt <= Date.now()) {
    cache.delete(userId);
    misses += 1;
    return null;
  }
  // Refresh insertion order for bounded LRU eviction.
  cache.delete(userId);
  cache.set(userId, entry);
  hits += 1;
  return entry.user;
}

export function setCachedJwtUser(user: CachedAuthUser): void {
  if (!user?.id) return;
  if (cache.has(user.id)) cache.delete(user.id);
  const limit = maxEntries();
  while (cache.size >= limit) {
    const oldest = cache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  cache.set(user.id, {
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      isActive: user.isActive,
      tokenVersion: user.tokenVersion ?? 0,
    },
    expiresAt: Date.now() + ttlMs(),
  });
}

export function invalidateJwtUserCache(userId?: string | null): void {
  if (userId) cache.delete(String(userId));
  else cache.clear();
}

export function clearJwtUserCache(): void {
  cache.clear();
}

export function jwtUserCacheStats(): { size: number; hits: number; misses: number; ttlMs: number } {
  return { size: cache.size, hits, misses, ttlMs: ttlMs() };
}
