import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as dns from 'dns';
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import { BadRequestException } from '@nestjs/common';
import { parseClampedInt, parseOptionalDateQuery } from '../common/query-params';
import { sanitizeDownloadFilename, contentDispositionAttachment } from '../common/http-filename';
import {
  createPinnedLookup,
  pinnedFetch,
  resolveSafeProviderTarget,
  assertSafeProviderUrl,
  isPrivateOrLocalAddress,
} from '../modules/external-source/url-safety';
import { HttpProviderAdapter } from '../modules/external-source/provider-adapters/http-provider-adapter';
import { CredentialVaultService } from '../modules/external-source/credential-vault.service';
import { ConnectivityStore } from '../modules/connectivity/connectivity.store';
import { acquireJobLease } from '../common/job-lease';
import { normalizeRiskGovernanceContract, RiskGovernanceContract } from '../modules/risk-governance/contract';

describe('Sprint 6 query-number clamping & filename sanitization', () => {
  it('rejects non-finite/decimal/array limits explicitly and clamps valid integers', () => {
    expect(parseClampedInt(undefined, { name: 'limit', defaultValue: 25, min: 1, max: 100 })).toBe(25);
    expect(parseClampedInt('50', { name: 'limit', defaultValue: 25, min: 1, max: 100 })).toBe(50);
    expect(parseClampedInt('99999', { name: 'limit', defaultValue: 25, min: 1, max: 100 })).toBe(100);
    expect(parseClampedInt('-5', { name: 'limit', defaultValue: 25, min: 1, max: 100 })).toBe(1);
    for (const bad of ['NaN', 'Infinity', '-Infinity', '1.5', 'abc', '1e3', ['1', '2'], NaN, Infinity]) {
      expect(() => parseClampedInt(bad as any, { name: 'limit', defaultValue: 25, min: 1, max: 100 }))
        .toThrow(BadRequestException);
    }
  });

  it('validates optional YYYY-MM-DD date queries strictly', () => {
    expect(parseOptionalDateQuery(undefined, 'date')).toBeUndefined();
    expect(parseOptionalDateQuery('2026-12-31', 'date')).toBe('2026-12-31');
    for (const bad of ['2026-13-01', '2026-02-30', '2026-12-31T00:00:00Z', '31-12-2026', 'abc', '20261231']) {
      expect(() => parseOptionalDateQuery(bad, 'date')).toThrow(BadRequestException);
    }
  });

  it('sanitizes download filenames and Content-Disposition headers', () => {
    expect(sanitizeDownloadFilename('Strategy_Report.pdf')).toBe('Strategy_Report.pdf');
    expect(sanitizeDownloadFilename('../../etc/passwd')).toBe('etc_passwd');
    expect(sanitizeDownloadFilename('report\r\nX-Injected: 1.pdf')).toBe('reportX-Injected_1.pdf');
    expect(sanitizeDownloadFilename('"quoted" name<>.md')).toBe('quoted_name.md');
    expect(sanitizeDownloadFilename('', 'fallback.pdf')).toBe('fallback.pdf');
    expect(contentDispositionAttachment('a"b\r\nc.pdf', 'fallback.pdf')).toBe('attachment; filename="abc.pdf"');
  });
});

describe('Sprint 6 DNS-pinning SSRF guard', () => {
  const originalAllow = process.env.ALLOW_PRIVATE_EXTERNAL_URLS;
  beforeEach(() => { delete process.env.ALLOW_PRIVATE_EXTERNAL_URLS; });
  afterEach(() => { vi.restoreAllMocks(); if (originalAllow === undefined) delete process.env.ALLOW_PRIVATE_EXTERNAL_URLS; else process.env.ALLOW_PRIVATE_EXTERNAL_URLS = originalAllow; });

  it('resolves a public address once and returns it for socket pinning', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
    const target = await resolveSafeProviderTarget('https://api.provider.com/v1', 'apiBaseUrl');
    expect(target.address).toBe('93.184.216.34');
    expect(target.family).toBe(4);
    expect(target.url.hostname).toBe('api.provider.com');
    // A second DNS lookup cannot change the pinned lookup result.
    const lookup = createPinnedLookup(target.address!, target.family);
    expect(await new Promise<any>((resolve, reject) => lookup('api.provider.com', {}, (err: any, address: any, family: any) => err ? reject(err) : resolve([address, family]))))
      .toEqual(['93.184.216.34', 4]);
    expect(await new Promise<any>((resolve, reject) => lookup('api.provider.com', { all: true }, (err: any, addresses: any) => err ? reject(err) : resolve(addresses))))
      .toEqual([{ address: '93.184.216.34', family: 4 }]);
  });

  it('rejects a hostname resolving to a private address at request time', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValueOnce([{ address: '10.0.0.5', family: 4 }] as any);
    await expect(assertSafeProviderUrl('https://rebind.provider.com/api', 'apiBaseUrl'))
      .rejects.toThrow(/resolves to a private, loopback or link-local address/i);
  });

  it('adapter passes the resolved pinned address/family to the fetch implementation', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
    const fetchMock = vi.fn(async (_url: any, _init?: any) => ({ status: 200, ok: true, text: async () => '{"ok":true}' } as any));
    const adapter = new HttpProviderAdapter(fetchMock as any);
    const ctx: any = {
      sourceId: 's6', provider: 'HTTP', baseUrl: 'https://api.provider.com', authType: 'NONE', credentials: {},
      settings: { endpoints: { test: { path: '/health' } }, timeoutMs: 2000, retryAttempts: 0 },
    };
    const result = await adapter.testConnection(ctx);
    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0][1] as any;
    expect(init.pinnedAddress).toBe('93.184.216.34');
    expect(init.pinnedFamily).toBe(4);
  });

  it('pinnedFetch connects to the pinned address while preserving the Host header', async () => {
    const seen: Array<{ host?: string; url?: string }> = [];
    const server = http.createServer((req, res) => {
      seen.push({ host: req.headers.host, url: req.url });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"pinned":true}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as any).port as number;
    try {
      const response = await pinnedFetch(new URL(`http://pinned-host.invalid:${port}/api/health?x=1`), {
        method: 'GET',
        headers: { accept: 'application/json' },
        pinnedAddress: '127.0.0.1',
        pinnedFamily: 4,
      });
      expect(response.status).toBe(200);
      expect(response.ok).toBe(true);
      expect(await response.text()).toBe('{"pinned":true}');
      expect(seen[0].url).toBe('/api/health?x=1');
      expect(seen[0].host).toBe(`pinned-host.invalid:${port}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('pinnedFetch refuses to send when no pinned address is supplied', async () => {
    await expect(pinnedFetch('https://api.provider.com/api', { method: 'GET' }))
      .rejects.toThrow(/DNS_NOT_PINNED/);
  });

  it('classifies IPv4-mapped and private literals as unsafe', () => {
    expect(isPrivateOrLocalAddress('::ffff:7f00:1')).toBe(true);
    expect(isPrivateOrLocalAddress('169.254.169.254')).toBe(true);
    expect(isPrivateOrLocalAddress('93.184.216.34')).toBe(false);
  });
});

describe('Sprint 6 failure injection & reliability helpers', () => {
  it('ConnectivityStore keeps dirty state and the previous file when disk write fails (ENOSPC)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-s6-store-'));
    const previousDir = process.env.CONNECTIVITY_DATA_DIR;
    process.env.CONNECTIVITY_DATA_DIR = dir;
    const store = new ConnectivityStore(new CredentialVaultService());
    try {
      await store.flush();
      const flushesBefore = store.persistenceStats.flushes;
      const spy = vi.spyOn(fs.promises, 'writeFile').mockRejectedValueOnce(Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }));
      // Trigger a state mutation via a save()/flush cycle.
      (store as any).dirty = true;
      await store.flush();
      expect(store.persistenceStats.dirty).toBe(true);
      spy.mockRestore();
      await store.flush();
      expect(store.persistenceStats.dirty).toBe(false);
      expect(store.persistenceStats.flushes).toBeGreaterThan(flushesBefore);
    } finally {
      try { await store.flush(); } catch { /* ignore */ }
      if (previousDir === undefined) delete process.env.CONNECTIVITY_DATA_DIR;
      else process.env.CONNECTIVITY_DATA_DIR = previousDir;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('external provider timeout fails closed as unreachable', async () => {
    let aborted = false;
    const fetchMock = vi.fn((_url: any, init: any) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => {
        aborted = true;
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      });
    }));
    const adapter = new HttpProviderAdapter(fetchMock as any);
    const ctx: any = {
      sourceId: 's6-timeout', provider: 'HTTP', baseUrl: 'https://api.provider.test', authType: 'NONE', credentials: {},
      settings: { endpoints: { test: { path: '/health' } }, timeoutMs: 1000, retryAttempts: 0 },
    };
    const result = await adapter.testConnection(ctx);
    expect(result.ok).toBe(false);
    expect(result.code).toBe('EXTERNAL-SRC-UNREACHABLE');
    expect(aborted).toBe(true);
  }, 15000);

  it('job lease acquisition fails closed when the database is down', async () => {
    const prisma: any = {
      backgroundJobLease: {
        findUnique: async () => { throw new Error('DB down'); },
        create: async () => null,
        update: async () => null,
        updateMany: async () => ({ count: 0 }),
      },
    };
    await expect(acquireJobLease(prisma, 'job-s6', 'replica-a', 10_000)).resolves.toBe(false);
  });

  it('governance contract normalization persists lastEditedBy fields', () => {
    const contract = normalizeRiskGovernanceContract({
      riskConfigId: 'RG-1', riskConfigVersion: 2, ownerUserId: 'u1', clientId: 'C1',
      standardRiskPercent: 1, capitalBasis: 100000, standardRiskAmount: 1000, maximumLoss: 1000,
      maximumCapital: 100000, maximumStrategies: 2,
      aggregateRisk: { maxAggregateRiskAmount: 1000, maxAggregateRiskPercent: 2, policyReference: 'MASTER:1' },
      exceptionCeiling: { standardRiskPercent: 1, status: 'NONE' },
      policyReference: { policyId: 'MASTER', policyVersion: 1, masterPolicyVersion: 1 },
      approvalStatus: 'DRAFT', lastUpdatedAt: '2026-12-31T00:00:00.000Z',
      lastEditedBy: 'user-editor', lastEditedByRole: 'trader', lastEditedAt: '2026-12-31T01:00:00.000Z',
    }) as RiskGovernanceContract;
    expect(contract.lastEditedBy).toBe('user-editor');
    expect(contract.lastEditedByRole).toBe('trader');
    expect(contract.lastEditedAt).toBe('2026-12-31T01:00:00.000Z');
  });
});
