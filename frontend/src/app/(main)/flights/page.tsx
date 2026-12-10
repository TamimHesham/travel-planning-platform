import Link from 'next/link';
import type { Metadata } from 'next';
import { Icon, PageTitle, Badge, Empty } from '@/components/ui';
import { card, blueButton, ghostButton } from '@/components/styles';
import { TripSearch, type FlightQuery } from '@/components/search/TripSearch';
import { FlightFilters, SortSelect } from './FlightFilters';
import { referenceData } from '@/lib/reference';
import { serverGet } from '@/lib/server';
import { money, airportLocal, duration, cabinLabel } from '@/lib/format';
import { readQuery, paxText, paxParams, type SP } from '@/lib/flightQuery';
import type { FlightResult } from '@/lib/types';

export const metadata: Metadata = { title: 'Flights' };
export const dynamic = 'force-dynamic'; // live seat counts and prices: always server-rendered per request

function cheapest(f: FlightResult, cabin: string) {
  const c = f.cabins.filter((x) => !cabin || x.category === cabin);
  return c.length ? Math.min(...c.map((x) => x.price)) : f.comparablePrice;
}

function FlightRow({ f, q, href, action }: { f: FlightResult; q: FlightQuery; href: string; action: string }) {
  const dep = airportLocal(f.departure.localDateTime), arr = airportLocal(f.arrival.localDateTime);
  const seats = Math.min(...f.cabins.filter((c) => !q.cabin || c.category === q.cabin).map((c) => c.availableSeats));
  const cab = f.cabins.find((c) => !q.cabin || c.category === q.cabin);
  const nextDay = arr.date !== dep.date;
  return <article className={`${card} grid items-center gap-5 p-6 sm:grid-cols-[1fr_2fr_1fr]`}>
    <div className="flex items-center gap-3"><span className="rounded-xl bg-blue-50 p-3 text-blue-600"><Icon name="plane" className="h-6 w-6" /></span><div><h3 className="font-bold">{f.airline.name}</h3><p className="mt-1 text-xs text-slate-600">{f.flightNumber} · {q.cabin ? cabinLabel[q.cabin] : `${f.cabins.length} cabin${f.cabins.length > 1 ? 's' : ''}`}</p></div></div>
    <div><div className="flex items-center justify-between gap-5"><div><strong className="text-xl">{dep.time}</strong><p className="mt-1 text-xs text-slate-600">{f.departure.airport} · {dep.date}</p></div><div className="flex-1 text-center"><p className="text-xs text-slate-600">{duration(f.durationMinutes)}</p><div className="my-2 flex items-center text-blue-600"><span className="h-px flex-1 bg-blue-200" /><Icon name="plane" className="mx-2 h-4 w-4" /><span className="h-px flex-1 bg-blue-200" /></div><p className="text-xs text-slate-600">Non-stop</p></div><div className="text-right"><strong className="text-xl">{arr.time}{nextDay && <sup className="ml-0.5 text-xs text-rose-600">+1</sup>}</strong><p className="mt-1 text-xs text-slate-600">{f.arrival.airport} · {arr.date}</p></div></div>
      <div className="mt-4 flex flex-wrap gap-2">{cab && <Badge tone="slate"><Icon name="bag" className="h-3.5 w-3.5" />{cab.freeBaggageAllowanceBags} × {cab.freeBaggageAllowanceKg} kg included</Badge>}{seats < 8 && <Badge tone="red">{seats} seat{seats === 1 ? '' : 's'} left</Badge>}</div></div>
    <div className="flex items-center justify-end gap-4 sm:flex-col sm:items-end"><p className="text-right"><span className="block text-xs text-slate-500">from</span><strong className="text-2xl">{money(cheapest(f, q.cabin))}</strong><span className="ml-1 text-xs text-slate-600">/ seat</span></p><Link className={blueButton + ' flex items-center'} href={href}>{action}</Link></div>
  </article>;
}

export default async function FlightsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const q = readQuery(sp);
  const { airports, cities } = await referenceData();
  const sort = ['price', 'departure', 'duration'].includes(sp.sort ?? '') ? sp.sort! : 'price';
  const picked = (sp.airlines ?? '').split(',').filter(Boolean);
  const raw = q.from === q.to ? null : await serverGet<FlightResult[] | { outbound: FlightResult[]; return?: FlightResult[] }>('/flights/search', {
    departureAirportCode: q.from, arrivalAirportCode: q.to, departureDate: q.depart, tripType: q.trip, returnDate: q.trip === 'round_trip' ? q.ret : undefined,
    cabin: q.cabin || undefined, adults: q.adults, children: q.children, infants: q.infants, minPrice: sp.minPrice, maxPrice: sp.maxPrice, sortBy: sort, sortOrder: 'asc',
  });
  // one-way searches return a plain list; round trips return { outbound, return }
  const res = raw && (raw.ok ? { ok: true as const, data: Array.isArray(raw.data) ? { outbound: raw.data, return: [] as FlightResult[] } : raw.data } : raw);
  const outId = sp.out;
  const stepTwo = q.trip === 'round_trip' && !!outId;
  const all = res?.ok ? (stepTwo ? res.data.return ?? [] : res.data.outbound) : [];
  const outbound = res?.ok ? res.data.outbound.find((f) => f.id === outId) : undefined;
  const airlines = [...new Map(all.map((f) => [f.airline.code, { code: f.airline.code, name: f.airline.name }])).values()];
  const shown = picked.length ? all.filter((f) => picked.includes(f.airline.code)) : all;
  const [legFrom, legTo] = stepTwo ? [q.to, q.from] : [q.from, q.to];
  const base = new URLSearchParams(Object.entries(sp).filter(([, v]) => v !== undefined) as [string, string][]);
  const pick = (f: FlightResult) => {
    if (q.trip === 'round_trip' && !stepTwo) { const p = new URLSearchParams(base); p.set('out', f.id); p.set('trip', 'round_trip'); p.set('ret', q.ret); p.set('depart', q.depart); p.delete('airlines'); return `/flights?${p}`; }
    const p = paxParams(q); if (stepTwo) p.set('ret', f.id);
    return `/flights/${stepTwo ? outId : f.id}?${p}`;
  };
  return <>
    <PageTitle eyebrow="A little curiosity. A whole world of possibilities." title="Your next adventure is a flight away." />
    <TripSearch compact airports={airports} cities={cities} flight={q} />
    <div className="mt-7 grid gap-6 lg:grid-cols-[260px_1fr]">
      <FlightFilters key={`${sp.minPrice}-${sp.maxPrice}`} airlines={airlines} />
      <section aria-live="polite">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-xl font-bold">{legFrom} <span className="px-2 text-blue-600">→</span> {legTo}</h2><p className="mt-2 text-slate-600">{shown.length} flight{shown.length === 1 ? '' : 's'} · {paxText(q)} · {q.cabin ? cabinLabel[q.cabin] : 'Any cabin'} · {q.trip === 'round_trip' ? 'Round trip' : 'One way'}</p></div><SortSelect value={sort} /></div>
        {q.trip === 'round_trip' && (!stepTwo
          ? <div className="mb-4 flex items-center gap-2 rounded-xl bg-blue-50 px-4 py-3 text-blue-900"><Icon name="info" className="h-4 w-4" /><span><strong>Step 1 of 2</strong> — choose your outbound flight. You’ll pick the return ({q.ret}) next.</span></div>
          : <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-emerald-900"><span className="flex items-center gap-2"><Icon name="check" className="h-4 w-4" /><span><strong>Outbound:</strong> {outbound ? `${outbound.airline.name} ${outbound.flightNumber} · ${airportLocal(outbound.departure.localDateTime).time}` : 'selected'}. <strong>Step 2 of 2</strong> — choose your return.</span></span><Link className="font-semibold underline" href={`/flights?${(() => { const p = new URLSearchParams(base); p.delete('out'); return p; })()}`}>Change outbound</Link></div>)}
        <p className="mb-4 flex items-center gap-2 text-xs text-slate-500"><Icon name="clock" className="h-3.5 w-3.5" />All times are local to each airport.</p>
        {q.from === q.to ? <Empty icon="plane" title="Pick two different airports." body="Departure and arrival airports must be different." />
          : !res?.ok ? <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900">{res?.message ?? 'Search failed.'}</div>
          : shown.length ? <div className="space-y-4">{shown.map((f) => <FlightRow key={f.id} f={f} q={q} href={pick(f)} action={q.trip === 'round_trip' && !stepTwo ? 'Choose outbound' : stepTwo ? 'Choose return' : 'Select flight'} />)}</div>
          : <Empty icon="plane" title="No flights found." body="No scheduled flights on that date have enough seats for your group. Try another date, a wider price range or another cabin." action={<Link className={ghostButton} href={`/flights?${paxParams(q)}&from=${q.from}&to=${q.to}`}>Reset filters</Link>} />}
      </section>
    </div>
  </>;
}
