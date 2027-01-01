import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { JwtStrategy } from '../modules/auth/jwt.strategy';
import {
  clearJwtUserCache,
  getCachedJwtUser,
  invalidateJwtUserCache,
  jwtUserCacheStats,
  setCachedJwtUser,
} from '../common/auth/jwt-user-cache';
import { TtlCache } from '../common/ttl-cache';
import { IntegrationDocsService } from '../modules/integration-docs/integration-docs.service';

describe('Sprint 3 JWT user cache', () => {
  const originalTtl = process.env.JWT_USER_CACHE_TTL_MS;
  const originalMax = process.env.JWT_USER_CACHE_MAX_ENTRIES;

  beforeEach(() => {
    clearJwtUserCache();
    delete process.env.JWT_USER_CACHE_TTL_MS;
    delete process.env.JWT_USER_CACHE_MAX_ENTRIES;
  });

  afterEach(() => {
    clearJwtUserCache();
    vi.useRealTimers();
    if (originalTtl === undefined) delete process.env.JWT_USER_CACHE_TTL_MS;
    else process.env.JWT_USER_CACHE_TTL_MS = originalTtl;
    if (originalMax === undefined) delete process.env.JWT_USER_CACHE_MAX_ENTRIES;
    else process.env.JWT_USER_CACHE_MAX_ENTRIES = originalMax;
  });

  it('hits the bounded cache within TTL and re-queries after invalidation', async () => {
    const row = { id: 'u1', email: 'u@test.local', role: 'trader', name: 'User', isActive: true, tokenVersion: 0 };
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue(row) } };
    const strategy = new JwtStrategy(prisma as any);

    await strategy.validate({ sub: 'u1', email: row.email, role: row.role, ver: 0 });
    await strategy.validate({ sub: 'u1', email: row.email, role: row.role, ver: 0 });
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
    expect(jwtUserCacheStats().hits).toBeGreaterThanOrEqual(1);

    invalidateJwtUserCache('u1');
    await strategy.validate({ sub: 'u1', email: row.email, role: row.role, ver: 0 });
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(2);
  });

  it('rejects revoked tokens immediately after tokenVersion changes and invalidation', async () => {
    const row = { id: 'u1', email: 'u@test.local', role: 'trader', name: 'User', isActive: true, tokenVersion: 0 };
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue(row) } };
    const strategy = new JwtStrategy(prisma as any);
    await strategy.validate({ sub: 'u1', email: row.email, role: row.role, ver: 0 });

    row.tokenVersion = 1;
    prisma.user.findUnique.mockResolvedValue({ ...row });
    invalidateJwtUserCache('u1');
    await expect(strategy.validate({ sub: 'u1', email: row.email, role: row.role, ver: 0 })).rejects.toThrow(
      UnauthorizedException,
    );
    // The revoked user is evicted from cache and re-checked on next request.
    expect(getCachedJwtUser('u1')).toBeNull();
  });

  it('rejects inactive users and does not cache them', async () => {
    const row = { id: 'u2', email: 'off@test.local', role: 'trader', name: 'Off', isActive: false, tokenVersion: 0 };
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue(row) } };
    const strategy = new JwtStrategy(prisma as any);
    await expect(strategy.validate({ sub: 'u2', email: row.email, role: row.role, ver: 0 })).rejects.toThrow(
      UnauthorizedException,
    );
    expect(getCachedJwtUser('u2')).toBeNull();
  });

  it('bounds cache size with LRU eviction and respects TTL expiry', () => {
    process.env.JWT_USER_CACHE_MAX_ENTRIES = '2';
    setCachedJwtUser({ id: 'a', email: 'a@x', role: 'viewer', name: 'A', isActive: true, tokenVersion: 0 });
    setCachedJwtUser({ id: 'b', email: 'b@x', role: 'viewer', name: 'B', isActive: true, tokenVersion: 0 });
    setCachedJwtUser({ id: 'c', email: 'c@x', role: 'viewer', name: 'C', isActive: true, tokenVersion: 0 });
    expect(jwtUserCacheStats().size).toBe(2);
    expect(getCachedJwtUser('a')).toBeNull();
    expect(getCachedJwtUser('c')).not.toBeNull();

    process.env.JWT_USER_CACHE_TTL_MS = '20';
    setCachedJwtUser({ id: 'd', email: 'd@x', role: 'viewer', name: 'D', isActive: true, tokenVersion: 0 });
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        expect(getCachedJwtUser('d')).toBeNull();
        resolve();
      }, 35);
    });
  });
});

describe('Sprint 3 TTL cache helper', () => {
  afterEach(() => vi.useRealTimers());

  it('expires entries by TTL, evicts oldest beyond maxEntries and clears explicitly', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-31T00:00:00Z'));
    const cache = new TtlCache<number>(1000, 2);
    cache.set('a', 1);
    cache.set('b', 2);
    expect(cache.get('a')).toBe(1);
    expect(cache.size).toBe(2);
    cache.set('c', 3, 5000);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.size).toBeLessThanOrEqual(2);
    expect(cache.get('c')).toBe(3);
    vi.advanceTimersByTime(1001);
    expect(cache.get('a')).toBeUndefined();
    cache.clear();
    expect(cache.size).toBe(0);
  });
});

describe('Sprint 3 integration-docs mtime cache', () => {
  it('caches metadata/content and refreshes when the file mtime/size changes', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-intdocs-'));
    const rel = path.join('docs', 'integration-phase1', 'canonical-strategy.schema.json');
    const file = path.join(tempRoot, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{"v":1}', 'utf8');
    try {
      const service = new IntegrationDocsService();
      (service as any).resolveRepoRoot = () => tempRoot;
      const first = service.list();
      const docKey = 'canonical-strategy-schema';
      const firstDoc = first.documents.find((d) => d.key === docKey)!;
      expect(firstDoc.available).toBe(true);
      expect((service as any).metadataCache.has(docKey)).toBe(true);

      const content1 = service.getContent(docKey);
      expect(content1.content).toBe('{"v":1}');
      expect((service as any).contentCache.has(docKey)).toBe(true);

      // Unchanged file: cached list + content return identical hash/content.
      const second = service.list();
      expect(second.documents.find((d) => d.key === docKey)?.md5).toBe(firstDoc.md5);
      expect(service.getContent(docKey).content).toBe('{"v":1}');

      // Modify file and advance mtime beyond filesystem resolution: cache invalidates.
      fs.writeFileSync(file, '{"v":2,"changed":true}', 'utf8');
      const future = new Date(Date.now() + 5000);
      fs.utimesSync(file, future, future);
      const third = service.list();
      const thirdDoc = third.documents.find((d) => d.key === docKey)!;
      expect(thirdDoc.md5).not.toBe(firstDoc.md5);
      expect(service.getContent(docKey).content).toBe('{"v":2,"changed":true}');
    } finally {
      try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });
});
