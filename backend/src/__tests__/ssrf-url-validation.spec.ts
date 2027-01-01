import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as dns from 'dns';
import { BadRequestException } from '@nestjs/common';
import { ExternalAuthType } from '@prisma/client';
import {
  assertSafeProviderUrl,
  assertSafeProviderUrlSync,
  isIpAllowed,
  isPrivateOrLocalAddress,
} from '../modules/external-source/url-safety';
import { HttpProviderAdapter } from '../modules/external-source/provider-adapters/http-provider-adapter';
import type { ProviderContext } from '../modules/external-source/provider-adapters/provider-adapter';

const originalAllowPrivate = process.env.ALLOW_PRIVATE_EXTERNAL_URLS;

function context(overrides: Partial<ProviderContext> = {}): ProviderContext {
  return {
    sourceId: 'source-1',
    provider: 'AALAP',
    baseUrl: 'https://api.provider.com',
    authType: ExternalAuthType.API_KEY,
    clientId: null,
    username: null,
    credentials: { apiKey: 'key-123' },
    settings: { endpoints: { test: { path: '/health' } } },
    ...overrides,
  };
}

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) } as Response;
}

describe('SSRF provider URL validation matrix (audit 1.11)', () => {
  beforeEach(() => {
    delete process.env.ALLOW_PRIVATE_EXTERNAL_URLS;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalAllowPrivate === undefined) delete process.env.ALLOW_PRIVATE_EXTERNAL_URLS;
    else process.env.ALLOW_PRIVATE_EXTERNAL_URLS = originalAllowPrivate;
  });

  it('rejects non-http(s) schemes, embedded credentials, malformed URLs and unsafe ports? (URLs only)', () => {
    for (const bad of [
      'ftp://provider.example/file',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'not a url',
      'http://user:pass@provider.example',
      'http://user@provider.example',
    ]) {
      expect(() => assertSafeProviderUrlSync(bad, 'apiBaseUrl'), bad).toThrow(BadRequestException);
    }
  });

  it('rejects private, loopback, link-local, CGNAT, metadata, multicast and reserved IPv4 literals', () => {
    const blocked = [
      'http://0.0.0.0/',
      'http://10.0.0.5/',
      'http://100.64.0.1/',
      'http://127.0.0.1:8080/',
      'http://169.254.169.254/latest/meta-data',
      'http://172.16.0.1/',
      'http://172.31.255.255/',
      'http://192.168.1.10/',
      'http://198.18.0.1/',
      'http://224.0.0.1/',
      'http://240.0.0.1/',
      'http://255.255.255.255/',
    ];
    for (const url of blocked) {
      expect(() => assertSafeProviderUrlSync(url, 'apiBaseUrl'), url).toThrow(BadRequestException);
      expect(isPrivateOrLocalAddress(new URL(url).hostname), url).toBe(true);
    }
  });

  it('rejects IPv6 loopback, unspecified, ULA, link-local, multicast and IPv4-mapped loopback/private', () => {
    const blocked = [
      '[::]',
      '[::1]',
      '[fc00::1]',
      '[fd12:3456:789a::1]',
      '[fe80::1]',
      '[ff02::1]',
      '[::ffff:127.0.0.1]',
      '[::ffff:10.0.0.1]',
      '[::ffff:192.168.1.1]',
    ];
    for (const host of blocked) {
      expect(isPrivateOrLocalAddress(host), host).toBe(true);
      expect(() => assertSafeProviderUrlSync(`http://${host}/`, 'apiBaseUrl'), host).toThrow(BadRequestException);
    }
    expect(isPrivateOrLocalAddress('[::ffff:8.8.8.8]')).toBe(false);
  });

  it('rejects localhost aliases and cloud metadata hostnames', () => {
    for (const host of ['localhost', 'api.localhost', 'metadata', 'metadata.google.internal']) {
      expect(isPrivateOrLocalAddress(host), host).toBe(true);
      expect(() => assertSafeProviderUrlSync(`https://${host}/`, 'apiBaseUrl'), host).toThrow(BadRequestException);
    }
  });

  it('allows public literal IPs and reserved test domains (without network DNS)', async () => {
    expect(assertSafeProviderUrlSync('https://8.8.8.8/api', 'apiBaseUrl').hostname).toBe('8.8.8.8');
    await expect(assertSafeProviderUrl('https://provider.example/api', 'apiBaseUrl')).resolves.toBeTruthy();
    await expect(assertSafeProviderUrl('https://provider.test/api', 'apiBaseUrl')).resolves.toBeTruthy();
  });

  it('fails closed when DNS lookup fails (audit 1.11) rather than deferring trust to fetch', async () => {
    vi.spyOn(dns.promises, 'lookup').mockRejectedValue(new Error('ENOTFOUND simulated'));
    await expect(assertSafeProviderUrl('https://api.provider.com/api', 'apiBaseUrl')).rejects.toThrow(
      /could not be resolved for SSRF validation/i,
    );
  });

  it('fails closed when DNS returns empty records', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([] as any);
    await expect(assertSafeProviderUrl('https://api.provider.com/api', 'apiBaseUrl')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects hostnames whose DNS resolves to a private or loopback address', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
      { address: '127.0.0.1', family: 4 },
    ] as any);
    await expect(assertSafeProviderUrl('https://api.provider.com/api', 'apiBaseUrl')).rejects.toThrow(
      /resolves to a private, loopback or link-local address/i,
    );

    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([{ address: '::1', family: 6 }] as any);
    await expect(assertSafeProviderUrl('https://api.provider.com/api', 'apiBaseUrl')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('allows a hostname that resolves only to public addresses', async () => {
    vi.spyOn(dns.promises, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as any);
    await expect(assertSafeProviderUrl('https://api.provider.com/api', 'apiBaseUrl')).resolves.toBeTruthy();
  });

  it('re-validates DNS at HTTP provider request time before any network call', async () => {
    const lookup = vi.spyOn(dns.promises, 'lookup');
    lookup.mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }] as any);
    const fetchMock = vi.fn(async () => jsonResponse(200, { ok: true }));
    const adapter = new HttpProviderAdapter(fetchMock as any);

    const first = await adapter.testConnection(context());
    expect(first.ok).toBe(true);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Sprint 6: the resolved public address is pinned and passed to the transport.
    expect((fetchMock.mock.calls[0] as any)[1]).toMatchObject({ pinnedAddress: '93.184.216.34', pinnedFamily: 4 });

    // DNS now resolves the same host to loopback -> second request must fail before fetch.
    lookup.mockResolvedValueOnce([{ address: '127.0.0.1', family: 4 }] as any);
    const second = await adapter.testConnection(context());
    expect(second.ok).toBe(false);
    expect(second.code).toBe('EXTERNAL-SRC-CONNECTION-FAILED');
    expect(second.message).toMatch(/private, loopback or link-local/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the explicit local-development escape hatch opt-in', async () => {
    process.env.ALLOW_PRIVATE_EXTERNAL_URLS = 'true';
    expect(assertSafeProviderUrlSync('http://127.0.0.1:8080/api', 'apiBaseUrl').hostname).toBe('127.0.0.1');
    const lookup = vi.spyOn(dns.promises, 'lookup');
    await expect(assertSafeProviderUrl('http://localhost:8080/api', 'apiBaseUrl')).resolves.toBeTruthy();
    expect(lookup).not.toHaveBeenCalled();
  });

  it('webhook IP allow-list handles exact IPs and IPv4 CIDRs only', () => {
    expect(isIpAllowed('192.168.1.25', ['192.168.1.0/24'])).toBe(true);
    expect(isIpAllowed('::ffff:192.168.1.25', ['192.168.1.0/24'])).toBe(true);
    expect(isIpAllowed('192.168.2.25', ['192.168.1.0/24'])).toBe(false);
    expect(isIpAllowed('10.0.0.7', ['10.0.0.7'])).toBe(true);
    expect(isIpAllowed('10.0.0.8', ['10.0.0.7'])).toBe(false);
    expect(isIpAllowed('', ['10.0.0.7'])).toBe(false);
    expect(isIpAllowed(null, ['10.0.0.7'])).toBe(false);
  });
});
