export interface CacheEntry<T> {
  value: T;
  expiresAt: number | null;
  createdAt: number;
  hits: number;
}

export class LRUCache<T> {
  private store = new Map<string, CacheEntry<T>>();
  private maxSize: number;
  private defaultTTL: number | null;

  constructor(maxSize = 100, defaultTTLMs: number | null = 5 * 60 * 1000) {
    this.maxSize = maxSize;
    this.defaultTTL = defaultTTLMs;
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    entry.hits++;
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, ttlMs?: number): void {
    if (this.store.has(key)) this.store.delete(key);
    else if (this.store.size >= this.maxSize) {
      const firstKey = this.store.keys().next().value;
      if (firstKey) this.store.delete(firstKey);
    }
    this.store.set(key, {
      value,
      expiresAt: ttlMs !== undefined ? Date.now() + ttlMs : this.defaultTTL ? Date.now() + this.defaultTTL : null,
      createdAt: Date.now(),
      hits: 0,
    });
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }

  get stats() {
    const entries = Array.from(this.store.values());
    const totalHits = entries.reduce((s, e) => s + e.hits, 0);
    return {
      size: this.store.size,
      maxSize: this.maxSize,
      hitRate: totalHits > 0 ? 1 : 0,
      totalHits,
    };
  }
}

export function memoize<T, A extends unknown[]>(fn: (...args: A) => T, ttlMs?: number): (...args: A) => T {
  const cache = new LRUCache<T>(50, ttlMs);
  return (...args: A): T => {
    const key = JSON.stringify(args);
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const result = fn(...args);
    cache.set(key, result);
    return result;
  };
}

export const globalCache = new LRUCache<unknown>(200, 10 * 60 * 1000);
