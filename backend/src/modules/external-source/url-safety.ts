import { BadRequestException } from '@nestjs/common';
import * as dns from 'dns';
import * as http from 'http';
import * as https from 'https';
import { isIP } from 'net';

/**
 * SSRF guard for operator-configured provider base URLs.
 *
 * External source connections attach stored credentials/tokens to outbound
 * requests, so an arbitrary operator-supplied URL could be used to probe the
 * internal network or exfiltrate a secret to a private address. We reject
 * non-http(s) schemes, embedded userinfo and any loopback / private /
 * link-local / metadata target (both literal IPs and hostnames that resolve to
 * them). `ALLOW_PRIVATE_EXTERNAL_URLS=true` is an explicit local-development
 * escape hatch for providers that genuinely run on localhost.
 */

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

export function allowPrivateProviderUrls(): boolean {
  return process.env.ALLOW_PRIVATE_EXTERNAL_URLS === 'true';
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet < 0 || octet > 255) return null;
    value = value * 256 + octet;
  }
  return value >>> 0;
}

const BLOCKED_IPV4_RANGES: Array<[number, number]> = [
  // 0.0.0.0/8 (this network)
  [ipv4ToInt('0.0.0.0')!, ipv4ToInt('0.255.255.255')!],
  // 10.0.0.0/8 (private)
  [ipv4ToInt('10.0.0.0')!, ipv4ToInt('10.255.255.255')!],
  // 100.64.0.0/10 (CGNAT)
  [ipv4ToInt('100.64.0.0')!, ipv4ToInt('100.127.255.255')!],
  // 127.0.0.0/8 (loopback)
  [ipv4ToInt('127.0.0.0')!, ipv4ToInt('127.255.255.255')!],
  // 169.254.0.0/16 (link-local / cloud metadata)
  [ipv4ToInt('169.254.0.0')!, ipv4ToInt('169.254.255.255')!],
  // 172.16.0.0/12 (private)
  [ipv4ToInt('172.16.0.0')!, ipv4ToInt('172.31.255.255')!],
  // 192.168.0.0/16 (private)
  [ipv4ToInt('192.168.0.0')!, ipv4ToInt('192.168.255.255')!],
  // 198.18.0.0/15 (benchmarking)
  [ipv4ToInt('198.18.0.0')!, ipv4ToInt('198.19.255.255')!],
  // 224.0.0.0/4 (multicast) + 240.0.0.0/4 (reserved)
  [ipv4ToInt('224.0.0.0')!, ipv4ToInt('255.255.255.255')!],
];

function isBlockedIpv4(ip: string): boolean {
  const value = ipv4ToInt(ip);
  if (value === null) return false;
  return BLOCKED_IPV4_RANGES.some(([start, end]) => value >= start && value <= end);
}

function expandIpv6(ip: string): string[] | null {
  const lower = ip.toLowerCase();
  const zoneIndex = lower.indexOf('%');
  const withoutZone = zoneIndex >= 0 ? lower.slice(0, zoneIndex) : lower;
  const halves = withoutZone.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (head.length + tail.length);
  if (missing < 0) return null;
  const groups = [...head, ...Array(missing).fill('0'), ...tail];
  return groups.length === 8 ? groups : null;
}

function isBlockedIpv6(ip: string): boolean {
  // Normalise IPv4-embedded IPv6 forms (e.g. `::ffff:127.0.0.1`) to hextets so
  // both dotted-quad and WHATWG-normalised hex (`::ffff:7f00:1`) are handled.
  let normalized = ip.toLowerCase();
  const lastColon = normalized.lastIndexOf(':');
  const tail = lastColon >= 0 ? normalized.slice(lastColon + 1) : '';
  if (tail && isIP(tail) === 4) {
    const octets = tail.split('.').map((part) => Number(part));
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${hi}:${lo}`;
  }
  const groups = expandIpv6(normalized);
  if (!groups) return false;
  const first = parseInt(groups[0], 16);
  const allZero = groups.every((group) => parseInt(group, 16) === 0);
  // :: (unspecified) and ::1 (loopback)
  if (allZero) return true;
  if (groups.slice(0, 7).every((g) => parseInt(g, 16) === 0) && parseInt(groups[7], 16) === 1) return true;
  // IPv4-mapped ::ffff:a.b.c.d
  const prefix = groups.slice(0, 6).map((g) => parseInt(g, 16));
  if (prefix.every((v, i) => v === (i === 5 ? 0xffff : 0))) {
    const hi = parseInt(groups[6], 16);
    const lo = parseInt(groups[7], 16);
    const mapped = `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
    return isBlockedIpv4(mapped);
  }
  // fc00::/7 (unique local), fe80::/10 (link-local), ff00::/8 (multicast)
  if ((first & 0xfe00) === 0xfc00) return true;
  if ((first & 0xffc0) === 0xfe80) return true;
  if ((first & 0xff00) === 0xff00) return true;
  return false;
}

export function isPrivateOrLocalAddress(hostname: string): boolean {
  let host = hostname.trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === 'metadata' || host === 'metadata.google.internal') return true;
  const family = isIP(host);
  if (family === 4) return isBlockedIpv4(host);
  if (family === 6) return isBlockedIpv6(host);
  return false;
}

/** Parses and statically validates a provider URL (scheme, userinfo, private literal). */
export function assertSafeProviderUrlSync(value: string, field: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BadRequestException(`${field} must be an absolute http(s) URL`);
  }
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
    throw new BadRequestException(`${field} must use http or https`);
  }
  if (allowPrivateProviderUrls()) return url;
  if (url.username || url.password) {
    throw new BadRequestException(`${field} must not embed credentials in the URL`);
  }
  if (isPrivateOrLocalAddress(url.hostname)) {
    throw new BadRequestException(
      `${field} must not target a private, loopback or link-local address`,
    );
  }
  return url;
}

const RESERVED_TEST_TLDS = /\.(example|test|invalid)$/i;

export interface PinnedSafeTarget {
  url: URL;
  /** Public address pinned for the request socket; null for local-dev escape hatch / reserved TLD. */
  address: string | null;
  family: 4 | 6 | null;
}

/** Static validation plus DNS resolution returning the exact public address to pin. */
export async function resolveSafeProviderTarget(value: string, field: string): Promise<PinnedSafeTarget> {
  const url = assertSafeProviderUrlSync(value, field);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (allowPrivateProviderUrls()) {
    const literal = isIP(host);
    return { url, address: literal ? host : null, family: literal === 4 ? 4 : literal === 6 ? 6 : null };
  }
  const literal = isIP(host);
  if (literal) return { url, address: host, family: literal === 4 ? 4 : 6 };
  // RFC 2606/6761 reserved names are used in local fixtures and never resolve publicly.
  if (RESERVED_TEST_TLDS.test(host)) return { url, address: null, family: null };
  try {
    const records = await dns.promises.lookup(host, { all: true, verbatim: true });
    if (!records.length) {
      throw new BadRequestException(`${field} could not resolve to any address`);
    }
    for (const record of records) {
      if (isPrivateOrLocalAddress(record.address)) {
        throw new BadRequestException(
          `${field} resolves to a private, loopback or link-local address`,
        );
      }
    }
    const chosen = records[0];
    return { url, address: chosen.address, family: chosen.family === 6 ? 6 : 4 };
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    // Fail closed when DNS validation cannot run instead of deferring trust to fetch().
    throw new BadRequestException(
      `${field} could not be resolved for SSRF validation: ${(error as Error)?.message || 'DNS lookup failed'}`,
    );
  }
}

/** Static validation plus a DNS resolve check that rejects private/link-local targets. */
export async function assertSafeProviderUrl(value: string, field: string): Promise<URL> {
  return (await resolveSafeProviderTarget(value, field)).url;
}

/**
 * Sprint 6: returns a Node `lookup` callback that always resolves the
 * hostname to the already-validated address, eliminating the DNS TOCTOU
 * (rebinding) window between validation and the actual socket connect.
 */
export function createPinnedLookup(address: string, family: number | null | undefined) {
  const pinnedFamily = family === 6 ? 6 : 4;
  return (
    _hostname: string,
    options: any,
    callback?: (err: NodeJS.ErrnoException | null, address: any, family?: number) => void,
  ) => {
    const opts = typeof options === 'function' ? {} : (options || {});
    const cb = typeof options === 'function' ? options : callback;
    if (typeof cb !== 'function') return;
    if (opts && opts.all) {
      cb(null, [{ address, family: pinnedFamily }], pinnedFamily);
    } else {
      cb(null, address, pinnedFamily);
    }
  };
}

export interface PinnedProviderFetchInit extends RequestInit {
  pinnedAddress?: string | null;
  pinnedFamily?: number | null;
}

/**
 * Fetch-compatible network call that connects only to the pinned public
 * address while preserving the original Host header and TLS SNI hostname.
 */
export async function pinnedFetch(input: any, init: PinnedProviderFetchInit = {}): Promise<any> {
  if (allowPrivateProviderUrls()) {
    return fetch(input, init as RequestInit);
  }
  const url = input instanceof URL ? input : new URL(String(input));
  const address = init.pinnedAddress;
  if (!address) {
    throw new Error('PROVIDER_DNS_NOT_PINNED: refusing unpinned provider request');
  }
  const headers: Record<string, string> = {};
  if (init.headers instanceof Headers) {
    init.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
  } else if (Array.isArray(init.headers)) {
    for (const [key, value] of init.headers) headers[String(key).toLowerCase()] = String(value);
  } else if (init.headers) {
    for (const [key, value] of Object.entries(init.headers as Record<string, string>)) {
      if (value !== undefined && value !== null) headers[key.toLowerCase()] = String(value);
    }
  }
  if (!headers.host) headers.host = url.host;
  const payload = typeof init.body === 'string' ? Buffer.from(init.body, 'utf8') : undefined;
  if (payload && headers['content-length'] === undefined) headers['content-length'] = String(payload.length);
  const transport = url.protocol === 'https:' ? https : http;
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const lookup = createPinnedLookup(address, init.pinnedFamily);
  return new Promise((resolve, reject) => {
    const req = transport.request(
      {
        protocol: url.protocol,
        hostname,
        port: url.port ? Number(url.port) : undefined,
        path: `${url.pathname}${url.search}`,
        method: (init.method || 'GET').toUpperCase(),
        headers,
        lookup: lookup as any,
        signal: init.signal as any,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        const maxBytes = 10 * 1024 * 1024;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            req.destroy(new Error('PROVIDER_RESPONSE_TOO_LARGE'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode || 0;
          resolve({
            status,
            ok: status >= 200 && status < 300,
            headers: res.headers,
            text: async () => text,
            json: async () => JSON.parse(text),
          });
        });
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function ipv4Allowed(ip: string, entries: string[]): boolean {
  const value = ipv4ToInt(ip);
  if (value === null) return false;
  for (const raw of entries) {
    const entry = raw.trim().toLowerCase();
    if (!entry) continue;
    if (entry === ip.toLowerCase()) return true;
    const [network, bitsRaw] = entry.split('/');
    if (bitsRaw === undefined) continue;
    const bits = Number(bitsRaw);
    const networkValue = ipv4ToInt(network);
    if (networkValue === null || !Number.isInteger(bits) || bits < 0 || bits > 32) continue;
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    if ((value & mask) === (networkValue & mask)) return true;
  }
  return false;
}

/** Checks a webhook caller IP against an allow-list of exact IPs / IPv4 CIDRs. */
export function isIpAllowed(ip: string | null | undefined, allowed: string[]): boolean {
  if (!ip) return false;
  const cleaned = ip.trim().replace(/^::ffff:/i, '');
  if (isIP(cleaned) === 4) return ipv4Allowed(cleaned, allowed);
  const lower = cleaned.toLowerCase();
  return allowed.some((entry) => entry.trim().toLowerCase() === lower);
}
