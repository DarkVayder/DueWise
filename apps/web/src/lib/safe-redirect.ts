/**
 * Only allow redirects to in-app paths, never to another origin.
 * Rejects protocol-relative (`//evil.com`) and backslash (`/\evil.com`) tricks.
 */
export function safeNextPath(value: string | null | undefined, fallback = '/app'): string {
  if (!value || !/^\/app(\/|$|\?)/.test(value) || value.includes('\\') || value.includes('//')) {
    return fallback;
  }
  return value;
}
