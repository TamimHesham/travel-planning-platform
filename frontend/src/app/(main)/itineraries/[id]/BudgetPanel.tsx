'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icon, Modal, Field, Skeleton, Confirm } from '@/components/ui';
import { card, input, blueButton, ghostButton, softButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, post, patch, del, ApiError } from '@/lib/api';
import { money, day, titleCase, dateTime, airportLocal, addDays } from '@/lib/format';
import type { Airport, BudgetEntry, BudgetSummary, FlightResult, Hotel, Itinerary, TransportCost } from '@/lib/types';

const CATS = ['accommodation', 'food', 'transportation', 'activities', 'other'];
const MODES = ['flight', 'train', 'bus', 'car', 'other'];

export function BudgetPanel({ it, version, currencies, airports, reload }: { it: Itinerary; version: number; currencies: string[]; airports: Airport[]; reload: () => Promise<void> }) {
  const toast = useToast();
  const [cur, setCur] = useState('EGP');
  const [sum, setSum] = useState<BudgetSummary | null>(null);
  const [sumErr, setSumErr] = useState('');
  const [entry, setEntry] = useState<(Partial<BudgetEntry> & { amountText: string }) | null>(null);
  const [trans, setTrans] = useState<(Partial<TransportCost> & { amountText: string }) | null>(null);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState<{ title: string; run: () => Promise<unknown> } | null>(null);
  const [stays, setStays] = useState<{ city: string; firstDayId: string; dayCount: number } | null>(null);
  const [flights, setFlights] = useState(false);
  const loadSum = useCallback(() => { setSumErr(''); get<BudgetSummary>(`/itineraries/${it._id}/budget-summary`, { currency: cur }).then(setSum).catch((e) => setSumErr(e instanceof ApiError ? e.message : 'Could not load the budget.')); }, [it._id, cur]);
  useEffect(() => { loadSum(); }, [loadSum, version]);
  const dayLabel = (id?: string) => { const d = it.days.find((x) => x._id === id); return d ? `Day ${d.dayNumber} · ${d.city}` : '—'; };

  async function save(kind: 'entry' | 'trans', e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const f = kind === 'entry' ? entry! : trans!;
    const amount = Number(f.amountText);
    if (!f.amountText || Number.isNaN(amount) || amount < 0) return setErr('Enter an amount of zero or more.');
    try {
      if (kind === 'entry') {
        const e2 = entry!; if (!e2.dayId) return setErr('Pick a day.');
        const body = { dayId: e2.dayId, category: e2.category, description: e2.description?.trim() || undefined, amount, currency: e2.currency };
        if (e2._id) await patch(`/itineraries/${it._id}/budgets/${e2._id}`, body); else await post(`/itineraries/${it._id}/budgets`, body);
        setEntry(null);
      } else {
        const t = trans!; if (!t.fromCity?.trim() || !t.toCity?.trim()) return setErr('Enter where you travel from and to.');
        const body = { fromCity: t.fromCity.trim(), toCity: t.toCity.trim(), transportMode: t.transportMode, dayId: t.dayId || undefined, amount, currency: t.currency, description: t.description?.trim() || undefined };
        if (t._id) await patch(`/itineraries/${it._id}/transport-costs/${t._id}`, body); else await post(`/itineraries/${it._id}/transport-costs`, body);
        setTrans(null);
      }
      toast('Budget updated.'); await reload();
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); }
  }

  const rateDates = sum ? Object.values(sum.exchangeRates).map((r) => r.date).filter(Boolean) as string[] : [];
  return <aside className="space-y-5">
    <div className={`${card} p-6`}>
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">Budget</h2><label className="flex items-center gap-2 text-sm text-slate-600">Show in<select aria-label="Display currency" value={cur} onChange={(e) => setCur(e.target.value)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-2 font-semibold">{currencies.map((c) => <option key={c}>{c}</option>)}</select></label></div>
      {sumErr ? <p role="alert" className="mt-3 text-sm text-rose-600">{sumErr}</p> : !sum ? <div className="mt-3"><Skeleton rows={1} /></div> : <>
        <p className="mt-4 text-3xl font-bold">{money(sum.convertedTotal, sum.targetCurrency)}</p>
        <p className="mt-1 text-xs text-slate-500">{rateDates.length ? `Exchange rates from ${dateTime(rateDates.sort().at(-1))}` : 'No conversion needed'}{sum.warning ? ` · ${sum.warning}` : ''}</p>
        {Object.keys(sum.convertedCategoryTotals).length > 0 && <ul className="mt-4 space-y-1.5 text-sm">{Object.entries(sum.convertedCategoryTotals).map(([k, v]) => <li key={k} className="flex justify-between"><span className="text-slate-600">{titleCase(k)}</span><span className="font-semibold">{money(v, sum.targetCurrency)}</span></li>)}</ul>}
        {sum.dayTotals.length > 0 && <><p className="mt-5 text-sm font-semibold">By day</p><ul className="mt-2 space-y-1 text-sm">{sum.dayTotals.map((d) => <li key={d.dayId} className="flex justify-between"><span className="text-slate-600">Day {d.dayNumber} · {d.city}</span><span>{money(d.total, sum.targetCurrency)}</span></li>)}</ul></>}
      </>}
    </div>
    {sum && sum.cityGroups.length > 0 && <div className={`${card} p-6`}><h2 className="text-lg font-bold">Stays & flights</h2><p className="mt-1 text-sm text-slate-600">Book straight from your plan.</p>
      <ul className="mt-4 space-y-3">{sum.cityGroups.map((g) => <li key={g.firstDayId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3"><div><p className="font-semibold">{g.city}</p><p className="text-xs text-slate-500">{g.dayCount} day{g.dayCount === 1 ? '' : 's'} · {money(g.subtotal, sum.targetCurrency)}</p></div><button className={`${softButton} min-h-9 px-3 text-sm`} onClick={() => setStays(g)}>Find stays</button></li>)}</ul>
      <button className={`${ghostButton} mt-3 flex w-full items-center justify-center gap-2`} onClick={() => setFlights(true)}><Icon name="plane" className="h-4 w-4" />Find flights to {it.days[0]?.city}</button></div>}
    <div className={`${card} p-6`}><div className="flex items-center justify-between"><h2 className="font-bold">Day expenses</h2><button disabled={!it.days.length} className="flex cursor-pointer items-center gap-1 text-sm font-semibold text-blue-600 disabled:opacity-40" onClick={() => { setErr(''); setEntry({ dayId: it.days[0]?._id, category: 'food', currency: 'EGP', amountText: '' }); }}><Icon name="plus" className="h-4 w-4" />Add</button></div>
      {!it.budgetEntries.length ? <p className="mt-3 text-sm text-slate-500">{it.days.length ? 'No expenses yet.' : 'Add a day first.'}</p> : <ul className="mt-3 divide-y divide-slate-100 text-sm">{it.budgetEntries.map((b) => <li key={b._id} className="flex items-center justify-between gap-2 py-2.5"><div><p className="font-medium">{titleCase(b.category)}{b.description ? ` · ${b.description}` : ''}</p><p className="text-xs text-slate-500">{dayLabel(b.dayId)}</p></div><div className="flex items-center gap-1"><span className="font-semibold">{money(b.amount, b.currency)}</span><button aria-label="Edit expense" className="cursor-pointer rounded p-1.5 text-slate-400 hover:text-blue-600" onClick={() => { setErr(''); setEntry({ ...b, amountText: String(b.amount) }); }}><Icon name="pen" className="h-3.5 w-3.5" /></button><button aria-label="Delete expense" className="cursor-pointer rounded p-1.5 text-slate-400 hover:text-rose-600" onClick={() => setConfirm({ title: 'Delete this expense?', run: () => del(`/itineraries/${it._id}/budgets/${b._id}`) })}><Icon name="trash" className="h-3.5 w-3.5" /></button></div></li>)}</ul>}</div>
    <div className={`${card} p-6`}><div className="flex items-center justify-between"><h2 className="font-bold">Getting between cities</h2><button className="flex cursor-pointer items-center gap-1 text-sm font-semibold text-blue-600" onClick={() => { setErr(''); setTrans({ transportMode: 'flight', currency: 'EGP', amountText: '', fromCity: '', toCity: '', dayId: it.days[0]?._id }); }}><Icon name="plus" className="h-4 w-4" />Add</button></div>
      {!it.transportCosts.length ? <p className="mt-3 text-sm text-slate-500">No transport costs yet.</p> : <ul className="mt-3 divide-y divide-slate-100 text-sm">{it.transportCosts.map((t) => <li key={t._id} className="flex items-center justify-between gap-2 py-2.5"><div><p className="font-medium">{t.fromCity} → {t.toCity} · {titleCase(t.transportMode)}</p><p className="text-xs text-slate-500">{t.dayId ? dayLabel(t.dayId) : t.date ? day(t.date) : ''}</p></div><div className="flex items-center gap-1"><span className="font-semibold">{money(t.amount, t.currency)}</span><button aria-label="Edit transport cost" className="cursor-pointer rounded p-1.5 text-slate-400 hover:text-blue-600" onClick={() => { setErr(''); setTrans({ ...t, amountText: String(t.amount) }); }}><Icon name="pen" className="h-3.5 w-3.5" /></button><button aria-label="Delete transport cost" className="cursor-pointer rounded p-1.5 text-slate-400 hover:text-rose-600" onClick={() => setConfirm({ title: 'Delete this transport cost?', run: () => del(`/itineraries/${it._id}/transport-costs/${t._id}`) })}><Icon name="trash" className="h-3.5 w-3.5" /></button></div></li>)}</ul>}</div>

    {entry && <Modal title={entry._id ? 'Edit expense' : 'Add an expense'} onClose={() => setEntry(null)}><form onSubmit={(e) => save('entry', e)} className="space-y-4">
      <div className="grid grid-cols-2 gap-3"><Field label="Day"><select className={input} value={entry.dayId} onChange={(e) => setEntry({ ...entry, dayId: e.target.value })}>{it.days.map((d) => <option key={d._id} value={d._id}>Day {d.dayNumber} · {d.city}</option>)}</select></Field><Field label="Category"><select className={input} value={entry.category} onChange={(e) => setEntry({ ...entry, category: e.target.value })}>{CATS.map((c) => <option key={c} value={c}>{titleCase(c)}</option>)}</select></Field></div>
      <Field label="Description" hint="Optional"><input className={input} maxLength={200} value={entry.description ?? ''} onChange={(e) => setEntry({ ...entry, description: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Amount"><input type="number" min={0} step="0.01" className={input} value={entry.amountText} onChange={(e) => setEntry({ ...entry, amountText: e.target.value })} /></Field><Field label="Currency"><select className={input} value={entry.currency} onChange={(e) => setEntry({ ...entry, currency: e.target.value })}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></Field></div>
      {err && <p role="alert" className="text-sm text-rose-600">{err}</p>}<div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setEntry(null)}>Cancel</button><button className={`${blueButton} flex-1`}>Save</button></div></form></Modal>}
    {trans && <Modal title={trans._id ? 'Edit transport cost' : 'Add a transport cost'} onClose={() => setTrans(null)}><form onSubmit={(e) => save('trans', e)} className="space-y-4">
      <div className="grid grid-cols-2 gap-3"><Field label="From"><input className={input} value={trans.fromCity} onChange={(e) => setTrans({ ...trans, fromCity: e.target.value })} /></Field><Field label="To"><input className={input} value={trans.toCity} onChange={(e) => setTrans({ ...trans, toCity: e.target.value })} /></Field></div>
      <div className="grid grid-cols-2 gap-3"><Field label="Mode"><select className={input} value={trans.transportMode} onChange={(e) => setTrans({ ...trans, transportMode: e.target.value })}>{MODES.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}</select></Field><Field label="Day" hint="Optional"><select className={input} value={trans.dayId ?? ''} onChange={(e) => setTrans({ ...trans, dayId: e.target.value })}><option value="">—</option>{it.days.map((d) => <option key={d._id} value={d._id}>Day {d.dayNumber} · {d.city}</option>)}</select></Field></div>
      <div className="grid grid-cols-2 gap-3"><Field label="Amount"><input type="number" min={0} step="0.01" className={input} value={trans.amountText} onChange={(e) => setTrans({ ...trans, amountText: e.target.value })} /></Field><Field label="Currency"><select className={input} value={trans.currency} onChange={(e) => setTrans({ ...trans, currency: e.target.value })}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></Field></div>
      {err && <p role="alert" className="text-sm text-rose-600">{err}</p>}<div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setTrans(null)}>Cancel</button><button className={`${blueButton} flex-1`}>Save</button></div></form></Modal>}
    {confirm && <Confirm title={confirm.title} body="This can’t be undone." action="Delete" onCancel={() => setConfirm(null)} onConfirm={async () => { const c = confirm; setConfirm(null); try { await c.run(); toast('Deleted.'); await reload(); } catch (e) { toast(e instanceof ApiError ? e.message : 'Could not delete.', 'error'); } }} />}
    {stays && <StaysModal it={it} group={stays} onClose={() => setStays(null)} />}
    {flights && <FlightsModal it={it} airports={airports} onClose={() => setFlights(false)} />}
  </aside>;
}

function StaysModal({ it, group, onClose }: { it: Itinerary; group: { city: string; firstDayId: string; dayCount: number }; onClose: () => void }) {
  const [guests, setGuests] = useState(2);
  const [res, setRes] = useState<Hotel[] | null>(null);
  const [err, setErr] = useState('');
  const first = it.days.find((d) => d._id === group.firstDayId);
  const checkIn = first?.date.slice(0, 10) ?? '', checkOut = checkIn ? addDays(checkIn, group.dayCount) : '';
  useEffect(() => { setRes(null); get<{ data: Hotel[] }>(`/itineraries/${it._id}/hotels`, { firstDayId: group.firstDayId, guests }).then((r) => setRes(r.data)).catch((e) => setErr(e instanceof ApiError ? e.message : 'Search failed.')); }, [it._id, group.firstDayId, guests]);
  return <Modal wide title={`Stays in ${group.city}`} onClose={onClose}>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><p className="text-slate-600">{day(checkIn)} → {day(checkOut)} · {group.dayCount} night{group.dayCount === 1 ? '' : 's'}</p><label className="flex items-center gap-2 text-sm">Guests<select value={guests} onChange={(e) => setGuests(Number(e.target.value))} className="min-h-10 rounded-xl border border-slate-200 px-2">{[1, 2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select></label></div>
    {err ? <p role="alert" className="text-rose-600">{err}</p> : !res ? <Skeleton rows={2} /> : !res.length ? <p className="text-slate-600">No hotel has rooms free for all these nights.</p>
      : <ul className="space-y-3">{res.map((h) => <li key={h._id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"><div><p className="font-semibold">{h.name} <span className="text-amber-500">{'★'.repeat(h.starRating)}</span></p><p className="text-sm text-slate-500">from {money(h.startingPrice)} / night</p></div><Link className={`${blueButton} flex items-center`} href={`/hotels/${h._id}?checkIn=${checkIn}&checkOut=${checkOut}&guests=${guests}&rooms=1`}>See rooms</Link></li>)}</ul>}
  </Modal>;
}

function FlightsModal({ it, airports, onClose }: { it: Itinerary; airports: Airport[]; onClose: () => void }) {
  const [origin, setOrigin] = useState('CAI');
  const [trip, setTrip] = useState<'one_way' | 'round_trip'>('round_trip');
  const [res, setRes] = useState<FlightResult[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    setRes(null); setErr('');
    get<{ results: (FlightResult[] | { outbound: FlightResult[] })[] }>(`/itineraries/${it._id}/flights`, { departureAirportCode: origin, tripType: trip })
      .then((r) => setRes(r.results.flatMap((x) => (Array.isArray(x) ? x : x.outbound))))
      .catch((e) => setErr(e instanceof ApiError ? e.message : 'Search failed.'));
  }, [it._id, origin, trip]);
  const last = it.days.at(-1)?.date.slice(0, 10);
  return <Modal wide title={`Flights to ${it.days[0]?.city}`} onClose={onClose}>
    <div className="mb-4 flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-sm">From<select value={origin} onChange={(e) => setOrigin(e.target.value)} className="min-h-10 rounded-xl border border-slate-200 px-2">{airports.map((a) => <option key={a.iataCode} value={a.iataCode}>{a.iataCode} · {a.city}</option>)}</select></label>
      <select aria-label="Trip type" value={trip} onChange={(e) => setTrip(e.target.value as 'one_way' | 'round_trip')} className="min-h-10 rounded-xl border border-slate-200 px-2 text-sm"><option value="round_trip">Round trip</option><option value="one_way">One way</option></select>
      <span className="text-sm text-slate-500">Departs {day(it.startDate)}{trip === 'round_trip' && last ? ` · returns ${day(last)}` : ''}</span></div>
    {err ? <p role="alert" className="text-rose-600">{err}</p> : !res ? <Skeleton rows={2} /> : !res.length ? <p className="text-slate-600">No flights found for those dates.</p>
      : <ul className="space-y-3">{res.map((f) => { const d = airportLocal(f.departure.localDateTime), a = airportLocal(f.arrival.localDateTime); return <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"><div><p className="font-semibold">{f.airline.name} {f.flightNumber}</p><p className="text-sm text-slate-500">{f.departure.airport} {d.date} {d.time} → {f.arrival.airport} {a.time} · from {money(f.comparablePrice)}</p></div><Link className={`${blueButton} flex items-center`} href={trip === 'round_trip' ? `/flights?from=${origin}&to=${f.arrival.airport}&depart=${it.startDate.slice(0, 10)}&trip=round_trip&ret=${last}&out=${f.id}` : `/flights/${f.id}`}>{trip === 'round_trip' ? 'Pick return' : 'Select'}</Link></li>; })}</ul>}
  </Modal>;
}
