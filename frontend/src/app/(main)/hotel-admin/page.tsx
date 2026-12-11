'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon, PageTitle, SectionHead, Stat, Table, Badge, Skeleton, ErrorState } from '@/components/ui';
import { statusTone, card } from '@/components/styles';
import { get } from '@/lib/api';
import { day, money, titleCase, todayIso, addDays } from '@/lib/format';
import { useHotel, type Reservation } from './useHotel';

export default function HotelOverview() {
  const { hotel, error } = useHotel();
  const [res, setRes] = useState<Reservation[] | null>(null);
  const [status, setStatus] = useState<{ status: string }[]>([]);
  useEffect(() => { if (!hotel) return; get<{ items: Reservation[] }>(`/hotels/${hotel._id}/reservations`, { page: 1 }).then((r) => setRes(r.items)).catch(() => setRes([])); get<{ rooms: { status: string }[] }>(`/hotels/${hotel._id}/rooms/status`, { checkIn: todayIso(), checkOut: addDays(todayIso(), 1) }).then((r) => setStatus(r.rooms)).catch(() => {}); }, [hotel]);
  if (error) return <ErrorState message={error} onRetry={() => location.reload()} />;
  if (!hotel || !res) return <Skeleton rows={3} />;
  const confirmed = res.filter((r) => r.status === 'confirmed');
  const revenue = res.filter((r) => ['confirmed', 'completed'].includes(r.status)).reduce((s, r) => s + r.amount.value, 0);
  return <>
    <PageTitle eyebrow={`${hotel.name} · Hotel moderator`} title={`Welcome back to ${hotel.name}.`} />
    {!hotel.isActive && <p role="alert" className="mb-5 rounded-xl bg-rose-50 p-4 text-rose-800">This hotel is deactivated by an admin — it can’t take bookings.</p>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Rooms" value={String(hotel.rooms.length)} icon="bed" note={`${hotel.rooms.filter((r) => r.isActive).length} active`} /><Stat label="Occupied tonight" value={`${status.filter((s) => s.status === 'booked').length}/${status.length || hotel.rooms.length}`} icon="hotel" /><Stat label="Upcoming reservations" value={String(confirmed.length)} icon="calendar" /><Stat label="Revenue" value={money(revenue)} icon="wallet" note="Confirmed + completed" /></div>
    <div className="mt-7 grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <section><SectionHead title="Latest reservations" action={<Link href="/hotel-admin/reservations" className="flex min-h-11 items-center gap-2 font-semibold text-blue-600">All reservations<Icon name="arrow" className="h-4 w-4" /></Link>} />
        <Table head={['Reference', 'Guest', 'Dates', 'Amount', 'Status']} empty="No reservations yet." rows={res.slice(0, 6).map((r) => [<span key="r" className="font-semibold">{r.reference}</span>, r.user.name, `${day(r.dates.start)} → ${day(r.dates.end)}`, money(r.amount.value, r.amount.currency), <Badge key="s" tone={statusTone(r.status)}>{titleCase(r.status)}</Badge>])} /></section>
      <section className={`${card} p-5`}><h2 className="text-lg font-bold">Quick actions</h2><ul className="mt-4 space-y-2">{[['bed', 'Add or edit rooms', '/hotel-admin/rooms'], ['calendar', 'Open dates or block a room', '/hotel-admin/availability'], ['shield', 'Update policies & photos', '/hotel-admin/settings']].map(([i, t, h]) => <li key={h}><Link href={h} className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 font-medium hover:bg-slate-100"><Icon name={i as 'bed'} className="h-4 w-4 text-blue-600" />{t}</Link></li>)}</ul></section>
    </div>
  </>;
}
