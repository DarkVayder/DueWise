import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/**
 * SSRF protections for any URL that Duewise accepts or forwards.
 *
 * - Only http/https, no embedded credentials, no unusual ports.
 * - Blocks localhost, internal TLDs, cloud metadata hosts and every non-public IP range
 *   (loopback, private, link-local, CGNAT, multicast, reserved, IPv4-mapped IPv6, ULA...).
 * - `assertResolvesPublic` re-checks the addresses DNS actually returns, so a public-looking
 *   hostname that resolves to a private address (DNS rebinding) is rejected.
 * - Redirect targets reported by providers are re-checked with `checkUrl` before their content
 *   is accepted.
 */

export type UrlCheck = { ok: true; url: URL } | { ok: false; reason: string };

const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443']);

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
  'instance-data.ec2.internal',
]);

const BLOCKED_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.intranet',
  '.lan',
  '.home.arpa',
  '.corp',
  '.private',
];

export const MAX_URL_LENGTH = 2048;

export function checkUrl(input: string): UrlCheck {
  if (typeof input !== 'string' || input.length === 0 || input.length > MAX_URL_LENGTH) {
    return { ok: false, reason: 'URL is empty or too long' };
  }
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { ok: false, reason: 'URL is not valid' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, reason: 'Only http and https URLs are allowed' };
  }
  if (url.username || url.password) {
    return { ok: false, reason: 'URLs must not contain credentials' };
  }
  if (!ALLOWED_PORTS.has(url.port)) {
    return { ok: false, reason: 'URL port is not allowed' };
  }

  // WHATWG URL normalises numeric/octal/hex IPv4 forms (e.g. http://2130706433/) to dotted quads.
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const bareHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;

  if (isIP(bareHost)) {
    return isPublicIp(bareHost)
      ? { ok: true, url }
      : { ok: false, reason: 'URL points to a private or reserved address' };
  }
  if (!bareHost.includes('.')) {
    return { ok: false, reason: 'URL host must be a public domain name' };
  }
  if (BLOCKED_HOSTNAMES.has(bareHost) || BLOCKED_SUFFIXES.some((s) => bareHost.endsWith(s))) {
    return { ok: false, reason: 'URL points to an internal host' };
  }
  return { ok: true, url };
}

/** Resolves the hostname and requires every returned address to be public. */
export async function assertResolvesPublic(
  input: string,
  resolve: (host: string) => Promise<string[]> = defaultResolve,
): Promise<UrlCheck> {
  const syntax = checkUrl(input);
  if (!syntax.ok) return syntax;
  const host = syntax.url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host)) return syntax;

  let addresses: string[];
  try {
    addresses = await resolve(host);
  } catch {
    return { ok: false, reason: 'URL host could not be resolved' };
  }
  if (addresses.length === 0) return { ok: false, reason: 'URL host could not be resolved' };
  if (!addresses.every(isPublicIp)) {
    return { ok: false, reason: 'URL host resolves to a private or reserved address' };
  }
  return syntax;
}

async function defaultResolve(host: string): Promise<string[]> {
  const results = await withTimeout(lookup(host, { all: true, verbatim: true }), 3_000);
  return results.map((r) => r.address);
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('DNS timeout')), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

export function isPublicIp(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isPublicIpv4(address);
  if (version === 6) return isPublicIpv6(address);
  return false;
}

function ipv4ToInt(address: string): number {
  return address.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

const IPV4_BLOCKS: Array<[string, number]> = [
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, incl. 169.254.169.254 cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // TEST-NET-1
  ['192.88.99.0', 24], // 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // TEST-NET-2
  ['203.0.113.0', 24], // TEST-NET-3
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved + broadcast
];

function isPublicIpv4(address: string): boolean {
  const value = ipv4ToInt(address);
  return !IPV4_BLOCKS.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (value & mask) === (ipv4ToInt(base) & mask);
  });
}

function expandIpv6(address: string): number[] | null {
  let addr = address.toLowerCase();
  const zone = addr.indexOf('%');
  if (zone >= 0) addr = addr.slice(0, zone);

  // Embedded IPv4 tail (e.g. ::ffff:127.0.0.1)
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(addr);
  if (v4?.[1]) {
    const n = ipv4ToInt(v4[1]);
    addr = addr.replace(v4[1], `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`);
  }
  const [head, tail] = addr.split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail ? tail.split(':') : [];
  const missing = 8 - headParts.length - tailParts.length;
  if (addr.includes('::') ? missing < 0 : missing !== 0) return null;
  const parts = [...headParts, ...Array<string>(Math.max(0, missing)).fill('0'), ...tailParts];
  const words = parts.map((p) => parseInt(p || '0', 16));
  return words.length === 8 && words.every((w) => w >= 0 && w <= 0xffff) ? words : null;
}

function isPublicIpv6(address: string): boolean {
  const w = expandIpv6(address);
  if (!w) return false;
  const [w0, w1, w2, w3, w4, w5, w6, w7] = w as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const allZeroPrefix = w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0;

  if (allZeroPrefix && w5 === 0 && w6 === 0 && (w7 === 0 || w7 === 1)) return false; // :: and ::1
  if (allZeroPrefix && w5 === 0xffff) {
    // IPv4-mapped
    return isPublicIpv4(`${w6 >> 8}.${w6 & 0xff}.${w7 >> 8}.${w7 & 0xff}`);
  }
  if (allZeroPrefix && w5 === 0) return false; // deprecated IPv4-compatible
  if (w0 === 0x64 && w1 === 0xff9b) {
    // NAT64 well-known prefix 64:ff9b::/96
    return isPublicIpv4(`${w6 >> 8}.${w6 & 0xff}.${w7 >> 8}.${w7 & 0xff}`);
  }
  if ((w0 & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((w0 & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((w0 & 0xffc0) === 0xfec0) return false; // fec0::/10 site-local (deprecated)
  if ((w0 & 0xff00) === 0xff00) return false; // multicast
  if (w0 === 0x2001 && w1 === 0x0db8) return false; // documentation
  if (w0 === 0x2002) {
    // 6to4: check the embedded IPv4 address
    return isPublicIpv4(`${w1 >> 8}.${w1 & 0xff}.${w2 >> 8}.${w2 & 0xff}`);
  }
  if (w0 === 0x0100 && w1 === 0 && w2 === 0 && w3 === 0) return false; // discard-only
  return true;
}
