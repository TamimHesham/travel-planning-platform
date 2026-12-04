// Browser-side API client. All calls go to our own origin (/api/*), which
// Next.js forwards to the NestJS backend. Auth lives in httpOnly cookies that
// the browser sends automatically; nothing is ever stored in localStorage.

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: string[],
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

export function qs(query?: Query) {
  if (!query) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

export function errorMessage(body: unknown, fallback: string) {
  if (body && typeof body === 'object' && 'message' in body) {
    const m = (body as { message: unknown }).message;
    if (Array.isArray(m)) return m.join(' · ');
    if (typeof m === 'string') return m;
  }
  return fallback;
}

let refreshing: Promise<boolean> | null = null;
async function tryRefresh() {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

export async function api<T = unknown>(
  path: string,
  opts: { method?: string; body?: unknown; query?: Query; form?: FormData; retry?: boolean } = {},
): Promise<T> {
  const res = await fetch(`/api${path}${qs(opts.query)}`, {
    method: opts.method ?? 'GET',
    credentials: 'include',
    headers: opts.form ? undefined : opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  // Access tokens are short-lived; refresh once transparently and retry.
  if (res.status === 401 && opts.retry !== false && !path.startsWith('/auth/')) {
    if (await tryRefresh()) return api<T>(path, { ...opts, retry: false });
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    const m = body && typeof body === 'object' && 'message' in body ? (body as { message: unknown }).message : undefined;
    throw new ApiError(res.status, errorMessage(body, res.status === 0 ? 'Network error' : `Request failed (${res.status})`), Array.isArray(m) ? m.map(String) : undefined);
  }
  return body as T;
}

export const get = <T>(path: string, query?: Query) => api<T>(path, { query });
export const post = <T>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body: body ?? {} });
export const patch = <T>(path: string, body?: unknown) => api<T>(path, { method: 'PATCH', body: body ?? {} });
export const put = <T>(path: string, body?: unknown) => api<T>(path, { method: 'PUT', body: body ?? {} });
export const del = <T>(path: string, body?: unknown) => api<T>(path, { method: 'DELETE', body });
export const upload = <T>(path: string, form: FormData) => api<T>(path, { method: 'POST', form });

/** GEN-08: JPG/PNG only, up to 5 MB. Checked here for fast feedback; the backend enforces it too. */
export function checkImage(file: File) {
  if (!['image/jpeg', 'image/png'].includes(file.type)) return 'Only JPG or PNG images are allowed.';
  if (file.size > 5 * 1024 * 1024) return 'Each image must be 5 MB or smaller.';
  return null;
}
