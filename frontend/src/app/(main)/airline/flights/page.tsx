'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, PageTitle, Table, Badge, Skeleton, ErrorState, Modal, Field, Pagination } from '@/components/ui';
import { statusTone, input, blueButton, ghostButton } from '@/components/styles';
import { get, post, ApiError } from '@/lib/api';
import { airportLocal, titleCase } from '@/lib/format';
import type { Airport, FlightDetail } from '@/lib/types';
import { useAirline, type ReportFlight } from '../useAirline';

export default function AirlineFlights() {
  const { airline, error } = useAirline();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<{ r: ReportFlight; d: FlightDetail | null }[] | null>(null);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [create, setCreate] = useState(false);
  const [airports, setAirports] = useState<Airport[]>([]);
  const load = useCallback(async () => {
    setRows(null);
    const rep = await get<{ flights: ReportFlight[]; total: number; pageSize: number }>('/flights/reports/bookings', { page }).catch(() => ({ flights: [], total: 0, pageSize: 10 }));
    setTotal(Math.ceil(rep.total / (rep.pageSize || 10)));
    setRows(await Promise.all(rep.flights.map(async (r) => ({ r, d: await get<FlightDetail>(`/flights/${r.flight.id}`).catch(() => null) }))));
  }, [page]);
  useEffect(() => { if (airline) load(); }, [airline, load]);
  useEffect(() => { get<{ items: Airport[] }>('/reference-data/airports').then((a) => setAirports(a.items)).catch(() => {}); }, []);
  if (error) return <ErrorState message={error} onRetry={() => location.reload()} />;
  const list = (rows ?? []).filter(({ r, d }) => (status === 'all' || r.flight.status === status) && (!q || `${r.flight.flightNumber} ${d?.departure.airport.iataCode} ${d?.arrival.airport.iataCode}`.toLowerCase().includes(q.toLowerCase())));
  return <>
    <PageTitle eyebrow={airline?.name ?? 'Your airline'} title="Flights" aside={<button className={`${blueButton} flex items-center gap-2`} onClick={() => setCreate(true)}><Icon name="plus" className="h-4 w-4" />New flight</button>} />
    <div className="mb-5 flex flex-wrap gap-3"><div className="flex min-h-12 flex-1 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4"><Icon name="search" className="h-4 w-4 text-slate-500" /><input aria-label="Search flights" placeholder="Search by flight number or airport…" value={q} onChange={(e) => setQ(e.target.value)} className="flex-1 bg-transparent outline-none" /></div><select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="min-h-12 rounded-xl border border-slate-200 bg-white px-3 font-semibold"><option value="all">All statuses</option><option value="scheduled">Scheduled</option><option value="cancelled">Cancelled</option><option value="completed">Completed</option></select></div>
    {!rows ? <Skeleton rows={4} /> : <Table head={['Flight', 'Route', 'Departs (local)', 'Sold', 'Status', '']} empty="No flights match." rows={list.map(({ r, d }) => { const b = r.availabilityByCabin.reduce((a, c) => a + c.booked, 0), c = r.availabilityByCabin.reduce((a, x) => a + x.capacity, 0); const t = d ? airportLocal(d.departure.localDateTime) : null; return [<span key="n" className="font-bold">{r.flight.flightNumber}</span>, d ? `${d.departure.airport.iataCode} → ${d.arrival.airport.iataCode}` : '—', t ? `${t.date} · ${t.time}` : '—', c ? `${b}/${c}` : <Badge key="nc" tone="amber">No cabins</Badge>, <Badge key="s" tone={statusTone(r.flight.status)}>{titleCase(r.flight.status)}</Badge>, <Link key="m" className={`${ghostButton} inline-flex items-center`} href={`/airline/flights/${r.flight.id}`}>{r.flight.status === 'scheduled' ? 'Manage' : 'View'}</Link>]; })} />}
    {total > 1 && <Pagination page={page} pages={total} onPage={setPage} />}
    {create && <CreateFlight airports={airports} code={airline?.code ?? ''} onClose={() => setCreate(false)} onDone={(id) => router.push(`/airline/flights/${id}?new=1`)} />}
  </>;
}

function CreateFlight({ airports, code, onClose, onDone }: { airports: Airport[]; code: string; onClose: () => void; onDone: (id: string) => void }) {
  const [f, setF] = useState({ flightNumber: code, from: airports[0]?.iataCode ?? 'CAI', to: airports[1]?.iataCode ?? 'DXB', dep: '', arr: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const x: Record<string, string> = {};
    if (!/^[A-Z0-9]{2}\d{1,4}$/.test(f.flightNumber.replace(/\s/g, '').toUpperCase())) x.flightNumber = 'Use the airline code plus 1–4 digits, e.g. SJ701.';
    if (f.from === f.to) x.to = 'Arrival must be a different airport.';
    if (!f.dep) x.dep = 'Choose the departure time.'; else if (new Date(f.dep) < new Date()) x.dep = 'Departure must be in the future.';
    if (!f.arr) x.arr = 'Choose the arrival time.';
    setErr(x); if (Object.keys(x).length) return;
    setBusy(true);
    try { const r = await post<{ _id?: string; id?: string }>('/flights', { flightNumber: f.flightNumber.replace(/\s/g, '').toUpperCase(), departureAirportCode: f.from, arrivalAirportCode: f.to, departureLocalDateTime: f.dep, arrivalLocalDateTime: f.arr }); onDone(String(r._id ?? r.id)); }
    catch (e2) { setErr({ form: e2 instanceof ApiError ? e2.message : 'Could not create the flight.' }); setBusy(false); }
  }
  const tz = (c: string) => airports.find((a) => a.iataCode === c)?.timeZone ?? '';
  return <Modal wide title="Schedule a new flight" onClose={onClose}><form onSubmit={submit} noValidate className="space-y-5">
    <Field label="Flight number" error={err.flightNumber}><input className={input} value={f.flightNumber} onChange={(e) => setF({ ...f, flightNumber: e.target.value })} /></Field>
    <div className="grid gap-4 md:grid-cols-2"><Field label="From"><select className={input} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })}>{airports.map((a) => <option key={a.iataCode} value={a.iataCode}>{a.iataCode} · {a.name}</option>)}</select></Field><Field label="To" error={err.to}><select className={input} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })}>{airports.map((a) => <option key={a.iataCode} value={a.iataCode}>{a.iataCode} · {a.name}</option>)}</select></Field></div>
    <div className="grid gap-4 md:grid-cols-2"><Field label={`Departure (local time${tz(f.from) ? `, ${tz(f.from)}` : ''})`} error={err.dep}><input type="datetime-local" className={input} value={f.dep} onChange={(e) => setF({ ...f, dep: e.target.value })} /></Field><Field label={`Arrival (local time${tz(f.to) ? `, ${tz(f.to)}` : ''})`} error={err.arr}><input type="datetime-local" className={input} value={f.arr} onChange={(e) => setF({ ...f, arr: e.target.value })} /></Field></div>
    <p className="text-sm text-slate-500">Enter each time in the airport’s own local time — we work out the duration across time zones. Add cabins next to open the flight for sale.</p>
    {err.form && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{err.form}</p>}
    <div className="flex gap-3"><button type="button" className={ghostButton} onClick={onClose}>Cancel</button><button disabled={busy} className={`${blueButton} flex-1`}>{busy ? 'Creating…' : 'Create flight'}</button></div>
  </form></Modal>;
}
