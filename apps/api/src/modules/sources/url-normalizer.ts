/**
 * Canonical form used to deduplicate sources and reuse earlier retrievals.
 *
 * - lower-cases scheme and host, drops `www.`, default ports, fragments and trailing slashes
 * - removes well-known tracking parameters and sorts the remaining query parameters
 *
 * The original URL is always kept alongside; the normalised form is only an identity key.
 */

const TRACKING_PARAMS = new Set([
  'gclid',
  'dclid',
  'fbclid',
  'msclkid',
  'yclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'ref_src',
  '_hsenc',
  '_hsmi',
  'srsltid',
]);

export interface NormalizedUrl {
  normalized: string;
  /** Registrable-ish host without `www.`, used for display and grouping. */
  domain: string;
}

export function normalizeUrl(input: string): NormalizedUrl | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  const host = url.hostname
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^www\./, '');
  const port =
    (url.protocol === 'http:' && url.port === '80') ||
    (url.protocol === 'https:' && url.port === '443')
      ? ''
      : url.port;

  const params = [...url.searchParams.entries()]
    .filter(
      ([key]) => !key.toLowerCase().startsWith('utm_') && !TRACKING_PARAMS.has(key.toLowerCase()),
    )
    .sort(([a, av], [b, bv]) => (a === b ? av.localeCompare(bv) : a.localeCompare(b)));
  const query = params.length ? `?${new URLSearchParams(params).toString()}` : '';

  let path = url.pathname.replace(/\/{2,}/g, '/');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  if (path === '/') path = '';

  // Scheme is folded to https: http and https copies of a page are the same source.
  return {
    normalized: `https://${host}${port ? `:${port}` : ''}${path}${query}`,
    domain: host,
  };
}
