'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon, PageTitle, SectionHead, Stat, Table, Badge, Skeleton, ErrorState } from '@/components/ui';
import { statusTone, card } from '@/components/styles';
import { get } from '@/lib/api';
import { dateTime, titleCase } from '@/lib/format';
import { useAirline, type ReportFlight } from './useAirline';

export default function AirlineOverview() {
  const { airline, error } = useAirline();
  const [report, setReport] = useState<{ flights: ReportFlight[]; total: number } | null>(null);
  useEffect(() => { if (airline) get<{ flights: ReportFlight[]; total: number }>('/flights/reports/bookings', { page: 1 }).then(setReport).catch(() => setReport({ flights: [], total: 0 })); }, [airline]);
  if (error) return <ErrorState message={error} onRetry={() => location.reload()} />;
  if (!airline || !report) return <Skeleton rows={3} />;
  const upcoming = report.flights.filter((f) => f.flight.status === 'scheduled' && new Date(f.flight.departureAtUtc) > new Date());
  const seats = report.flights.reduce((s, f) => s + f.availabilityByCabin.reduce((a, c) => a + c.booked, 0), 0);
  const cap = report.flights.reduce((s, f) => s + f.availabilityByCabin.reduce((a, c) => a + c.capacity, 0), 0);
  const held = report.flights.reduce((s, f) => s + f.availabilityByCabin.reduce((a, c) => a + c.held, 0), 0);
  const soldOut = report.flights.flatMap((f) => f.availabilityByCabin.filter((c) => c.available === 0 && f.flight.status === 'scheduled').map((c) => `${titleCase(c.cabinCategory)} on ${f.flight.flightNumber}`));
  return <>
    <PageTitle eyebrow={`${airline.name} · Airline moderator`} title={`Welcome back, ${airline.name}.`} />
    {!airline.isActive && <p role="alert" className="mb-5 rounded-xl bg-rose-50 p-4 text-rose-800">Your airline is deactivated by an admin — its flights can’t be booked.</p>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Upcoming flights" value={String(upcoming.length)} icon="plane" note={`${report.total} flights in total`} /><Stat label="Seats sold" value={seats.toLocaleString()} icon="ticket" note={cap ? `${Math.round((seats / cap) * 100)}% of capacity` : undefined} /><Stat label="Seats on hold" value={String(held)} icon="clock" note="Released after 10 minutes" /><Stat label="Bookings" value={String(report.flights.reduce((s, f) => s + f.bookings.length, 0))} icon="case" /></div>
    <div className="mt-7 grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <section><SectionHead title="Next departures" action={<Link href="/airline/flights" className="flex min-h-11 items-center gap-2 font-semibold text-blue-600">All flights<Icon name="arrow" className="h-4 w-4" /></Link>} />
        <Table head={['Flight', 'Departs', 'Sold', 'Status']} empty="No flights yet." rows={[...upcoming].sort((a, b) => a.flight.departureAtUtc.localeCompare(b.flight.departureAtUtc)).slice(0, 5).map((f) => { const b = f.availabilityByCabin.reduce((a, c) => a + c.booked, 0), c = f.availabilityByCabin.reduce((a, x) => a + x.capacity, 0); return [<Link key="n" className="font-bold text-blue-700" href={`/airline/flights/${f.flight.id}`}>{f.flight.flightNumber}</Link>, dateTime(f.flight.departureAtUtc), <div key="l" className="w-28"><div className="h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-blue-600" style={{ width: `${c ? (b / c) * 100 : 0}%` }} /></div><p className="mt-1 text-xs text-slate-500">{b}/{c}</p></div>, <Badge key="s" tone={statusTone(f.flight.status)}>{titleCase(f.flight.status)}</Badge>]; })} /></section>
      <section className={`${card} p-5`}><h2 className="text-lg font-bold">Needs attention</h2><ul className="mt-4 space-y-3">{soldOut.length ? soldOut.slice(0, 4).map((s) => <li key={s} className="flex gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><Icon name="ban" className="h-4 w-4 shrink-0" />{s} is sold out.</li>) : <li className="text-sm text-slate-500">Nothing urgent right now.</li>}<li><Link href="/airline/policies" className="flex gap-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700 hover:bg-slate-100"><Icon name="shield" className="h-4 w-4 shrink-0" />Review your cancellation policy</Link></li></ul></section>
    </div>
  </>;
}
