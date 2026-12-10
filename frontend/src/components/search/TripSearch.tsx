'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, SearchField, Chips } from '@/components/ui';
import { blueButton, input } from '@/components/styles';
import type { Airport, City } from '@/lib/types';
import { addDays, todayIso } from '@/lib/format';

export type FlightQuery = { from: string; to: string; depart: string; ret: string; trip: 'round_trip' | 'one_way'; adults: number; children: number; infants: number; cabin: string };
export type HotelQuery = { city: string; checkIn: string; checkOut: string; guests: number; rooms: number };

export function flightHref(q: FlightQuery) {
  const p = new URLSearchParams({ from: q.from, to: q.to, depart: q.depart, trip: q.trip, adults: String(q.adults), children: String(q.children), infants: String(q.infants) });
  if (q.trip === 'round_trip') p.set('ret', q.ret);
  if (q.cabin) p.set('cabin', q.cabin);
  return `/flights?${p}`;
}
export function hotelHref(q: HotelQuery) {
  return `/hotels?${new URLSearchParams({ city: q.city, checkIn: q.checkIn, checkOut: q.checkOut, guests: String(q.guests), rooms: String(q.rooms) })}`;
}

function TravelerPicker({ q, set }: { q: FlightQuery; set: (p: Partial<FlightQuery>) => void }) {
  const [open, setOpen] = useState(false);
  const total = q.adults + q.children + q.infants;
  const row = (label: string, sub: string, key: 'adults' | 'children' | 'infants', min: number) => <div className="flex items-center justify-between py-2"><div><p className="font-semibold">{label}</p><p className="text-xs text-slate-500">{sub}</p></div><div className="flex items-center gap-3"><button type="button" aria-label={`Fewer ${label}`} disabled={q[key] <= min || (key === 'adults' && q.adults <= q.infants)} onClick={() => set({ [key]: q[key] - 1 })} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-slate-300 disabled:opacity-30">−</button><span className="w-4 text-center font-semibold">{q[key]}</span><button type="button" aria-label={`More ${label}`} disabled={total >= 9 || (key === 'infants' && q.infants >= q.adults)} onClick={() => set({ [key]: q[key] + 1 })} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-slate-300 disabled:opacity-30">+</button></div></div>;
  return <div className="relative"><SearchField label="Travelers · Cabin" icon="users"><button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="w-full cursor-pointer truncate text-left font-semibold">{total} traveler{total > 1 ? 's' : ''} · {q.cabin ? q.cabin.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'Any cabin'}</button></SearchField>
    {open && <div className="absolute right-0 z-30 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl">{row('Adults', '12+ years', 'adults', 1)}{row('Children', '2–11 · own seat, full fare', 'children', 0)}{row('Infants', 'Under 2 · on a lap, 10% fare', 'infants', 0)}<div className="mt-2 border-t border-slate-100 pt-3"><p className="mb-2 font-semibold">Cabin class <span className="font-normal text-slate-500">(optional)</span></p><select aria-label="Cabin class" value={q.cabin} onChange={(e) => set({ cabin: e.target.value })} className={input}><option value="">Any cabin</option><option value="economy">Economy</option><option value="premium_economy">Premium Economy</option><option value="business">Business</option><option value="first">First</option></select></div><button type="button" className={`${blueButton} mt-3 w-full`} onClick={() => setOpen(false)}>Done</button></div>}
  </div>;
}

export function TripSearch({ airports, cities, compact, initialTab = 'flights', flight, hotel }: { airports: Airport[]; cities: City[]; compact?: boolean; initialTab?: 'flights' | 'hotels'; flight?: Partial<FlightQuery>; hotel?: Partial<HotelQuery> }) {
  const router = useRouter();
  const [tab, setTab] = useState(initialTab);
  const start = addDays(todayIso(), 14);
  const [f, setF] = useState<FlightQuery>({ from: 'CAI', to: 'DXB', depart: start, ret: addDays(start, 7), trip: 'round_trip', adults: 1, children: 0, infants: 0, cabin: '', ...flight });
  const [h, setH] = useState<HotelQuery>({ city: 'Dubai', checkIn: start, checkOut: addDays(start, 3), guests: 2, rooms: 1, ...hotel });
  const [error, setError] = useState('');
  const setFl = (p: Partial<FlightQuery>) => setF((o) => ({ ...o, ...p }));
  const sel = 'w-full min-w-0 cursor-pointer bg-transparent font-semibold outline-none';
  return <section className={`relative z-10 rounded-2xl border border-slate-200 bg-white p-4 md:p-5 ${compact ? '' : 'mx-3 -mt-5 shadow-[0_8px_30px_-12px_#17223b25] md:mx-6'}`} aria-label="Plan your trip">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100"><div className="flex gap-5" role="tablist">{([{ k: 'flights', label: 'Flights', icon: 'plane' }, { k: 'hotels', label: 'Hotels', icon: 'hotel' }] as const).map((t) => <button type="button" role="tab" aria-selected={tab === t.k} key={t.k} onClick={() => { setTab(t.k); setError(''); }} className={`flex min-h-11 cursor-pointer items-center gap-2 border-b-2 px-1 pb-3 font-semibold ${tab === t.k ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-600 hover:text-blue-600'}`}><Icon name={t.icon} className="h-4 w-4" />{t.label}</button>)}</div>
      {tab === 'flights' && <div className="mb-3"><Chips items={['Round trip', 'One way'] as const} value={f.trip === 'round_trip' ? 'Round trip' : 'One way'} onChange={(v) => setFl({ trip: v === 'Round trip' ? 'round_trip' : 'one_way' })} /></div>}</div>
    {tab === 'flights'
      ? <form onSubmit={(e) => { e.preventDefault(); if (f.from === f.to) return setError('Departure and arrival airports must be different.'); if (f.trip === 'round_trip' && f.ret < f.depart) return setError('Return date must be on or after the departure date.'); setError(''); router.push(flightHref(f)); }} className="grid grid-cols-1 items-end gap-3 md:grid-cols-2 xl:grid-cols-[1fr_auto_1fr_0.9fr_0.9fr_1fr_auto]">
        <SearchField label="From" icon="map"><select aria-label="Departure airport" value={f.from} onChange={(e) => setFl({ from: e.target.value })} className={sel}>{airports.map((a) => <option key={a.iataCode} value={a.iataCode}>{a.iataCode} · {a.name.replace(/ (International )?Airport$/, '')}</option>)}</select></SearchField>
        <button type="button" aria-label="Swap airports" onClick={() => setFl({ from: f.to, to: f.from })} className="hidden h-9 w-9 cursor-pointer items-center justify-center self-center rounded-full border border-slate-200 text-slate-600 xl:flex"><Icon name="swap" className="h-4 w-4" /></button>
        <SearchField label="To" icon="map"><select aria-label="Arrival airport" value={f.to} onChange={(e) => setFl({ to: e.target.value })} className={sel}>{airports.map((a) => <option key={a.iataCode} value={a.iataCode}>{a.iataCode} · {a.name.replace(/ (International )?Airport$/, '')}</option>)}</select></SearchField>
        <SearchField label="Departure" icon="calendar"><input type="date" aria-label="Departure date" required min={todayIso()} value={f.depart} onChange={(e) => setFl({ depart: e.target.value })} className="w-full min-w-0 bg-transparent text-sm font-semibold outline-none" /></SearchField>
        <SearchField label="Return" icon="calendar"><input type="date" aria-label="Return date" disabled={f.trip === 'one_way'} min={f.depart} value={f.trip === 'one_way' ? '' : f.ret} onChange={(e) => setFl({ ret: e.target.value })} className="w-full min-w-0 bg-transparent text-sm font-semibold outline-none disabled:text-slate-400" /></SearchField>
        <TravelerPicker q={f} set={setFl} />
        <button className={`${blueButton} flex h-16 items-center justify-center gap-2 px-6`}><Icon name="search" className="h-4 w-4" />Search</button>
      </form>
      : <form onSubmit={(e) => { e.preventDefault(); if (h.checkOut <= h.checkIn) return setError('Check-out must be after check-in.'); if (h.checkIn < todayIso()) return setError('Check-in can’t be in the past.'); setError(''); router.push(hotelHref(h)); }} className="grid grid-cols-1 items-end gap-3 md:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_0.8fr_0.7fr_auto]">
        <SearchField label="City" icon="map"><select aria-label="Destination city" value={h.city} onChange={(e) => setH({ ...h, city: e.target.value })} className={sel}>{cities.map((c) => <option key={c.city_id} value={c.name}>{c.name}</option>)}</select></SearchField>
        <SearchField label="Check-in" icon="calendar"><input type="date" aria-label="Check-in date" required min={todayIso()} value={h.checkIn} onChange={(e) => setH({ ...h, checkIn: e.target.value })} className="w-full min-w-0 bg-transparent text-sm font-semibold outline-none" /></SearchField>
        <SearchField label="Check-out" icon="calendar"><input type="date" aria-label="Check-out date" required min={addDays(h.checkIn, 1)} value={h.checkOut} onChange={(e) => setH({ ...h, checkOut: e.target.value })} className="w-full min-w-0 bg-transparent text-sm font-semibold outline-none" /></SearchField>
        <SearchField label="Guests" icon="users"><select aria-label="Guests" value={h.guests} onChange={(e) => setH({ ...h, guests: Number(e.target.value) })} className={sel}>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n} guest{n > 1 ? 's' : ''}</option>)}</select></SearchField>
        <SearchField label="Rooms" icon="bed"><select aria-label="Rooms" value={h.rooms} onChange={(e) => setH({ ...h, rooms: Number(e.target.value) })} className={sel}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} room{n > 1 ? 's' : ''}</option>)}</select></SearchField>
        <button className={`${blueButton} flex h-16 items-center justify-center gap-2 px-6`}><Icon name="search" className="h-4 w-4" />Search</button>
      </form>}
    {error && <p role="alert" className="mt-3 flex items-center gap-2 text-sm font-medium text-rose-600"><Icon name="alert" className="h-4 w-4" />{error}</p>}
  </section>;
}
