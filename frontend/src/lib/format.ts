export const PLATFORM_CURRENCY = process.env.NEXT_PUBLIC_PLATFORM_CURRENCY ?? 'EGP';

export function money(n: number | null | undefined, currency = PLATFORM_CURRENCY) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n);
  } catch {
    return `${n.toLocaleString('en-US')} ${currency}`;
  }
}

/** "2026-12-16T07:30" (already local to the airport) → "Wed, Dec 16 · 07:30". Never shifted to the viewer's zone (GEN-06). */
export function airportLocal(local: string) {
  const [d, t] = local.split('T');
  const date = new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  return { date, time: (t ?? '').slice(0, 5) };
}

export function day(iso: string | Date | undefined | null, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }) {
  if (!iso) return '—';
  const d = typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00Z`) : new Date(iso);
  return d.toLocaleDateString('en-US', { ...opts, timeZone: typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? 'UTC' : undefined });
}

export function dateTime(iso: string | undefined | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function duration(min: number) {
  return `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;
}

export const cabinLabel: Record<string, string> = { economy: 'Economy', premium_economy: 'Premium Economy', business: 'Business', first: 'First' };
export const titleCase = (s: string) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export function addDays(iso: string, n: number) {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const todayIso = () => new Date().toISOString().slice(0, 10);
export const initials = (name: string) => name.split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('');
