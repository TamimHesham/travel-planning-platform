'use client';
import { useEffect, useState } from 'react';
import { PageTitle, Table, Badge, Skeleton, ErrorState, Pagination } from '@/components/ui';
import { statusTone, input } from '@/components/styles';
import { get } from '@/lib/api';
import { day, money, titleCase } from '@/lib/format';
import { useHotel, type Reservation } from '../useHotel';

export default function Reservations() {
  const { hotel, error } = useHotel();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<{ items: Reservation[]; total: number; pageSize?: number } | null>(null);
  useEffect(() => { if (hotel) { setData(null); get<{ items: Reservation[]; total: number; pageSize?: number }>(`/hotels/${hotel._id}/reservations`, { page, status: status || undefined, from: from || undefined, to: to || undefined }).then(setData).catch(() => setData({ items: [], total: 0 })); } }, [hotel, page, status, from, to]);
  if (error) return <ErrorState message={error} onRetry={() => location.reload()} />;
  return <>
    <PageTitle eyebrow={hotel?.name ?? 'Your hotel'} title="Reservations" />
    <div className="mb-5 flex flex-wrap gap-3"><select aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={`${input} w-48`}><option value="">All statuses</option>{['pending_payment', 'confirmed', 'completed', 'cancelled', 'expired'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</select><label className="flex items-center gap-2 text-sm">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${input} w-44`} /></label><label className="flex items-center gap-2 text-sm">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${input} w-44`} /></label></div>
    {!data ? <Skeleton rows={4} /> : <><Table head={['Reference', 'Guest', 'Check-in', 'Check-out', 'Amount', 'Status']} empty="No reservations match." rows={data.items.map((r) => [<span key="r" className="font-semibold">{r.reference}</span>, r.user.name, day(r.dates.start), day(r.dates.end), money(r.amount.value, r.amount.currency), <Badge key="s" tone={statusTone(r.status)}>{titleCase(r.status)}</Badge>])} />
      <Pagination page={page} pages={Math.max(1, Math.ceil(data.total / (data.pageSize ?? 10)))} onPage={setPage} /></>}
  </>;
}
