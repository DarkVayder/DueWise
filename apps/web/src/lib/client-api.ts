'use client';

import type { ApiErrorBody } from '@duewise/shared';

export class ClientApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function errorFrom(res: Response): Promise<ClientApiError> {
  const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
  const message = Array.isArray(body?.message) ? body.message.join('; ') : body?.message;
  return new ClientApiError(res.status, message ?? `Request failed (${res.status})`);
}

/** Calls the API through the same-origin BFF proxy (the token never reaches the browser). */
export async function bff<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/bff/${path.replace(/^\/+/, '')}`, {
      method: init.method ?? 'GET',
      headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
    });
  } catch {
    throw new ClientApiError(0, 'Network error. Check your connection and try again.');
  }
  if (res.status === 401) {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    throw new ClientApiError(401, 'Please sign in again.');
  }
  if (!res.ok) throw await errorFrom(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Downloads a file produced by the API (e.g. a PDF export). */
export async function bffDownload(
  path: string,
  body: unknown,
  fallbackName: string,
): Promise<void> {
  const res = await fetch(`/bff/${path.replace(/^\/+/, '')}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await errorFrom(res);
  const disposition = res.headers.get('content-disposition') ?? '';
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
