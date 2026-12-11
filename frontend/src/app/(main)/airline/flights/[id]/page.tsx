'use client';
import Link from 'next/link';
import { use, useCallback, useEffect, useState } from 'react';
import { Icon, PageTitle, Tabs, Badge, Table, Skeleton, ErrorState, Modal, Field, Confirm, Pagination } from '@/components/ui';
import { statusTone, card, input, blueButton, ghostButton, dangerButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, post, patch, del, ApiError } from '@/lib/api';
import { airportLocal, cabinLabel, money, titleCase, duration } from '@/lib/format';
import type { Cabin, FlightDetail } from '@/lib/types';

const TABS = ['Cabins & prices', 'Schedule', 'Bookings & passengers'] as const;
const CATS = ['economy', 'premium_economy', 'business', 'first'];
type CabinForm = { category: string; totalSeats: string; price: string; freeBaggageAllowanceKg: string; freeBaggageAllowanceBags: string; extraBaggagePrice: string; maxExtraBagsPerPassenger: string; isNew: boolean };
type Pax = { bookings: { _id: string; bookingReference: string; cabinCategory: string; seats: number; passengerNames: string[]; status: string }[]; pagination: { page: number; pages: number; total: number } };

export default function ManageFlight({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const [f, setF] = useState<FlightDetail | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<(typeof TABS)[number]>('Cabins & prices');
  const [cab, setCab] = useState<CabinForm | null>(null);
  const [cabErr, setCabErr] = useState('');
  const [removeCab, setRemoveCab] = useState<string | null>(null);
  const [cancel, setCancel] = useState(false);
  const [sched, setSched] = useState<{ dep: string; arr: string } | null>(null);
  const [schedErr, setSchedErr] = useState('');
  const [pax, setPax] = useState<Pax | null>(null);
  const [paxPage, setPaxPage] = useState(1);
  const load = useCallback(async () => { try { const x = await get<FlightDetail>(`/flights/${id}`); setF(x); setSched({ dep: x.departure.localDateTime.slice(0, 16), arr: x.arrival.localDateTime.slice(0, 16) }); } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not load the flight.'); } }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (tab === 'Bookings & passengers') get<Pax>(`/flights/${id}/passengers`, { page: paxPage }).then(setPax).catch(() => setPax({ bookings: [], pagination: { page: 1, pages: 1, total: 0 } })); }, [tab, id, paxPage]);
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!f || !sched) return <Skeleton rows={3} />;
  const editable = f.status === 'scheduled';
  const d = airportLocal(f.departure.localDateTime);

  async function saveCabin(e: React.FormEvent) {
    e.preventDefault(); if (!cab) return; setCabErr('');
    const n = (k: keyof CabinForm) => Number(cab[k]);
    if (!(n('totalSeats') >= 1)) return setCabErr('Seats must be at least 1.');
    if (!(n('price') > 0)) return setCabErr('Price must be more than 0.');
    if ([n('freeBaggageAllowanceKg'), n('freeBaggageAllowanceBags'), n('extraBaggagePrice'), n('maxExtraBagsPerPassenger')].some((v) => Number.isNaN(v) || v < 0)) return setCabErr('Baggage values must be zero or more.');
    if (n('maxExtraBagsPerPassenger') > 0 && !(n('extraBaggagePrice') > 0)) return setCabErr('Set a price for extra bags, or set max extra bags to 0.');
    const body = { totalSeats: n('totalSeats'), price: n('price'), currency: 'EGP', freeBaggageAllowanceKg: n('freeBaggageAllowanceKg'), freeBaggageAllowanceBags: n('freeBaggageAllowanceBags'), extraBaggagePrice: n('extraBaggagePrice'), maxExtraBagsPerPassenger: n('maxExtraBagsPerPassenger') };
    try { if (cab.isNew) await post(`/flights/${id}/cabins`, { category: cab.category, ...body }); else await patch(`/flights/${id}/cabins/${cab.category}`, body); toast('Cabin saved. New prices apply to new bookings only.'); setCab(null); load(); }
    catch (x) { setCabErr(x instanceof ApiError ? x.message : 'Could not save the cabin.'); }
  }
  async function saveSched(e: React.FormEvent) {
    e.preventDefault(); setSchedErr('');
    try { await patch(`/flights/${id}`, { departureLocalDateTime: sched!.dep, arrivalLocalDateTime: sched!.arr }); toast('Schedule updated. Booked passengers are notified.'); load(); }
    catch (x) { setSchedErr(x instanceof ApiError ? x.message : 'Could not update the schedule.'); }
  }
  async function csv() {
    const res = await fetch(`/api/flights/${id}/passengers.csv`, { credentials: 'include' });
    if (!res.ok) return toast('Could not export the passenger list.', 'error');
    const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = `passengers-${f!.flightNumber}.csv`; a.click(); URL.revokeObjectURL(url);
  }
  const used = f.cabins.map((c) => c.category);
  const blank = (c: Partial<Cabin> = {}, isNew = true): CabinForm => ({ category: c.category ?? CATS.find((x) => !used.includes(x)) ?? 'economy', totalSeats: String(c.totalSeats ?? 100), price: String(c.price ?? ''), freeBaggageAllowanceKg: String(c.freeBaggageAllowanceKg ?? 23), freeBaggageAllowanceBags: String(c.freeBaggageAllowanceBags ?? 1), extraBaggagePrice: String(c.extraBaggagePrice ?? 1500), maxExtraBagsPerPassenger: String(c.maxExtraBagsPerPassenger ?? 2), isNew });
  return <>
    <Link href="/airline/flights" className="mb-4 flex min-h-11 w-fit items-center gap-2 font-semibold text-blue-600"><Icon name="arrow" className="h-4 w-4 rotate-180" />All flights</Link>
    <PageTitle eyebrow={`${f.departure.airport.iataCode} → ${f.arrival.airport.iataCode} · ${d.date} ${d.time} local · ${duration(f.durationMinutes)}`} title={`Flight ${f.flightNumber}`} aside={<div className="flex items-center gap-3"><Badge tone={statusTone(f.status ?? 'scheduled')}>{titleCase(f.status ?? 'scheduled')}</Badge>{editable && <button className={dangerButton} onClick={() => setCancel(true)}>Cancel flight</button>}</div>} />
    <Tabs items={TABS} value={tab} onChange={setTab} />
    {!editable && <div className="mb-5 flex gap-3 rounded-xl bg-slate-100 p-4 text-slate-700"><Icon name="lock" className="h-5 w-5" />This flight is {f.status}, so it can’t be edited or booked.</div>}
    {tab === 'Cabins & prices' && <><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{f.cabins.map((c) => <div key={c.category} className={`${card} p-5`}><div className="flex items-center justify-between"><h3 className="font-bold">{cabinLabel[c.category]}</h3>{editable && <div className="flex gap-2"><button className="cursor-pointer text-sm font-semibold text-blue-600" onClick={() => { setCabErr(''); setCab(blank(c, false)); }}>Edit</button>{c.bookedSeats + c.heldSeats === 0 && <button className="cursor-pointer text-sm font-semibold text-rose-600" onClick={() => setRemoveCab(c.category)}>Remove</button>}</div>}</div>
      <p className="mt-3 text-2xl font-bold">{money(c.price)}</p><p className="text-sm text-slate-500">per seat</p><div className="mt-4 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-blue-600" style={{ width: `${(c.bookedSeats / c.totalSeats) * 100}%` }} /></div><p className="mt-2 text-sm text-slate-600">{c.bookedSeats} sold · {c.heldSeats} held · {c.availableSeats} left of {c.totalSeats}</p><p className="mt-2 text-xs text-slate-500">{c.freeBaggageAllowanceBags} × {c.freeBaggageAllowanceKg} kg included · extra bag {money(c.extraBaggagePrice)} (max {c.maxExtraBagsPerPassenger})</p></div>)}
      {editable && used.length < 4 && <button onClick={() => { setCabErr(''); setCab(blank()); }} className="flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 font-semibold text-blue-600 hover:bg-blue-50"><Icon name="plus" />Add cabin class</button>}</div>
      {!f.cabins.length && <p className="mt-4 text-slate-600">Add at least one cabin to put this flight on sale.</p>}</>}
    {tab === 'Schedule' && <form onSubmit={saveSched} className={`${card} max-w-2xl space-y-5 p-6`}><div className="grid gap-4 md:grid-cols-2"><Field label={`Departure (${f.departure.airport.iataCode}, ${f.departure.airport.timeZone})`}><input disabled={!editable} type="datetime-local" className={input} value={sched.dep} onChange={(e) => setSched({ ...sched, dep: e.target.value })} /></Field><Field label={`Arrival (${f.arrival.airport.iataCode}, ${f.arrival.airport.timeZone})`}><input disabled={!editable} type="datetime-local" className={input} value={sched.arr} onChange={(e) => setSched({ ...sched, arr: e.target.value })} /></Field></div><p className="text-sm text-slate-500">Times are local to each airport. Passengers with bookings get a notification when the schedule changes.</p>{schedErr && <p role="alert" className="text-sm text-rose-600">{schedErr}</p>}{editable && <button className={blueButton}>Save schedule</button>}</form>}
    {tab === 'Bookings & passengers' && <><div className="mb-4 flex justify-end"><button className={`${ghostButton} flex items-center gap-2`} onClick={csv}><Icon name="download" className="h-4 w-4" />Export passenger list (CSV)</button></div>
      {!pax ? <Skeleton rows={2} /> : <><Table head={['Booking', 'Passengers', 'Cabin', 'Seats', 'Status']} empty="No bookings yet." rows={pax.bookings.map((b) => [<span key="r" className="font-semibold">{b.bookingReference}</span>, b.passengerNames.join(', '), cabinLabel[b.cabinCategory], String(b.seats), <Badge key="s" tone={statusTone(b.status)}>{titleCase(b.status)}</Badge>])} />{pax.pagination.pages > 1 && <Pagination page={paxPage} pages={pax.pagination.pages} onPage={setPaxPage} />}</>}</>}
    {cab && <Modal title={cab.isNew ? 'Add cabin class' : `Edit ${cabinLabel[cab.category]}`} onClose={() => setCab(null)}><form onSubmit={saveCabin} className="space-y-4">
      <Field label="Cabin class" hint="Each class can be used once per flight."><select disabled={!cab.isNew} className={input} value={cab.category} onChange={(e) => setCab({ ...cab, category: e.target.value })}>{CATS.filter((c) => !cab.isNew || !used.includes(c)).map((c) => <option key={c} value={c}>{cabinLabel[c]}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Seats"><input type="number" min={1} className={input} value={cab.totalSeats} onChange={(e) => setCab({ ...cab, totalSeats: e.target.value })} /></Field><Field label="Price per seat (EGP)"><input type="number" min={1} className={input} value={cab.price} onChange={(e) => setCab({ ...cab, price: e.target.value })} /></Field></div>
      <div className="grid grid-cols-2 gap-3"><Field label="Free bags"><input type="number" min={0} className={input} value={cab.freeBaggageAllowanceBags} onChange={(e) => setCab({ ...cab, freeBaggageAllowanceBags: e.target.value })} /></Field><Field label="Free kg per bag"><input type="number" min={0} className={input} value={cab.freeBaggageAllowanceKg} onChange={(e) => setCab({ ...cab, freeBaggageAllowanceKg: e.target.value })} /></Field></div>
      <div className="grid grid-cols-2 gap-3"><Field label="Extra bag price (EGP)"><input type="number" min={0} className={input} value={cab.extraBaggagePrice} onChange={(e) => setCab({ ...cab, extraBaggagePrice: e.target.value })} /></Field><Field label="Max extra bags"><input type="number" min={0} className={input} value={cab.maxExtraBagsPerPassenger} onChange={(e) => setCab({ ...cab, maxExtraBagsPerPassenger: e.target.value })} /></Field></div>
      {cabErr && <p role="alert" className="text-sm text-rose-600">{cabErr}</p>}
      <div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setCab(null)}>Cancel</button><button className={`${blueButton} flex-1`}>Save cabin</button></div></form></Modal>}
    {removeCab && <Confirm title={`Remove ${cabinLabel[removeCab]}?`} body="This cabin has no bookings, so it can be removed." action="Remove cabin" onCancel={() => setRemoveCab(null)} onConfirm={async () => { const c = removeCab; setRemoveCab(null); try { await del(`/flights/${id}/cabins/${c}`); toast('Cabin removed.'); load(); } catch (x) { toast(x instanceof ApiError ? x.message : 'Could not remove.', 'error'); } }} />}
    {cancel && <Confirm title={`Cancel flight ${f.flightNumber}?`} action="Cancel flight & refund" onCancel={() => setCancel(false)} onConfirm={async () => { setCancel(false); try { await patch(`/flights/${id}/cancel`); toast('Flight cancelled. Passengers are notified and refunded in full.'); load(); } catch (x) { toast(x instanceof ApiError ? x.message : 'Could not cancel.', 'error'); } }} body={<>Every confirmed passenger gets a full refund and a notification. This can’t be undone.</>} />}
  </>;
}
