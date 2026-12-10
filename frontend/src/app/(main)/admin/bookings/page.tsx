'use client';
import { useEffect, useState } from 'react';
import { PageTitle, Table, Badge, Skeleton, Pagination } from '@/components/ui';
import { statusTone, input } from '@/components/styles';
import { get } from '@/lib/api';
import { day, money, titleCase } from '@/lib/format';

type B = { id: string; type: string; reference: string; user: { name: string }; provider?: { name: string }; providers?: { name: string }[]; dates: { start: string; end?: string }; amount: { value: number; currency: string }; status: string };

export default function AdminBookings() {
  const [q, setQ] = useState({ type: '', status: '', from: '', to: '', page: 1 });
  const [data, setData] = useState<{ items: B[]; totalPages: number } | null>(null);
  useEffect(() => { setData(null); get<{ items: B[]; totalPages: number }>('/admin/bookings', { type: q.type || undefined, status: q.status || undefined, from: q.from || undefined, to: q.to || undefined, page: q.page }).then(setData).catch(() => setData({ items: [], totalPages: 1 })); }, [q]);
  return <>
    <PageTitle eyebrow="Every flight booking and hotel reservation" title="Bookings" />
    <div className="mb-5 flex flex-wrap gap-3"><select aria-label="Type" value={q.type} onChange={(e) => setQ({ ...q, type: e.target.value, page: 1 })} className={`${input} w-40`}><option value="">All types</option><option value="flight">Flights</option><option value="hotel">Hotels</option></select><select aria-label="Status" value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value, page: 1 })} className={`${input} w-48`}><option value="">All statuses</option>{['pending_payment', 'confirmed', 'completed', 'cancelled', 'expired'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</select><label className="flex items-center gap-2 text-sm">From<input type="date" value={q.from} onChange={(e) => setQ({ ...q, from: e.target.value, page: 1 })} className={`${input} w-44`} /></label><label className="flex items-center gap-2 text-sm">To<input type="date" value={q.to} onChange={(e) => setQ({ ...q, to: e.target.value, page: 1 })} className={`${input} w-44`} /></label></div>
    {!data ? <Skeleton rows={4} /> : <><Table head={['Reference', 'Type', 'Traveller', 'Provider', 'Dates', 'Amount', 'Status']} empty="No bookings match." rows={data.items.map((b) => [<span key="r" className="font-semibold">{b.reference}</span>, titleCase(b.type), b.user.name, (b.providers ?? (b.provider ? [b.provider] : [])).map((p) => p.name).join(' + ') || '—', `${day(b.dates.start)}${b.dates.end ? ` → ${day(b.dates.end)}` : ''}`, money(b.amount.value, b.amount.currency), <Badge key="s" tone={statusTone(b.status)}>{titleCase(b.status)}</Badge>])} />
      <Pagination page={q.page} pages={Math.max(1, data.totalPages)} onPage={(p) => setQ({ ...q, page: p })} /></>}
  </>;
}
