import 'server-only';
import { cookies } from 'next/headers';
import { qs } from './api';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';

export type Result<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

async function parse<T>(res: Response): Promise<Result<T>> {
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (res.ok) return { ok: true, data: body as T };
  const m = body && typeof body === 'object' && 'message' in body ? (body as { message: unknown }).message : undefined;
  return { ok: false, status: res.status, message: Array.isArray(m) ? m.join(' · ') : typeof m === 'string' ? m : `Request failed (${res.status})` };
}

/** Dynamic SSR: forwards the visitor's auth cookie so the backend can authorise the request. */
export async function serverGet<T>(path: string, query?: Record<string, string | number | undefined | null>): Promise<Result<T>> {
  const jar = await cookies();
  const token = jar.get('access_token')?.value;
  try {
    const res = await fetch(`${API_URL}/api${path}${qs(query)}`, {
      cache: 'no-store',
      headers: token ? { cookie: `access_token=${token}` } : {},
    });
    return parse<T>(res);
  } catch {
    return { ok: false, status: 503, message: 'The server is unreachable. Please try again shortly.' };
  }
}

/** ISR: public data only (no cookies), cached and re-generated every `revalidate` seconds. */
export async function publicGet<T>(path: string, revalidate = 60, query?: Record<string, string | number | undefined>): Promise<Result<T>> {
  try {
    const res = await fetch(`${API_URL}/api${path}${qs(query)}`, { next: { revalidate } });
    return parse<T>(res);
  } catch {
    return { ok: false, status: 503, message: 'The server is unreachable. Please try again shortly.' };
  }
}

/** Reads the role from the (httpOnly) access-token cookie on the server, for layout decisions only. */
export async function sessionRole(): Promise<string | null> {
  const token = (await cookies()).get('access_token')?.value;
  if (!token) return null;
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).role ?? null;
  } catch {
    return null;
  }
}
