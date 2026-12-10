'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Icon, Field, Stepper, Skeleton } from '@/components/ui';
import { card, input, blueButton, ghostButton } from '@/components/styles';
import { get, post, ApiError } from '@/lib/api';
import { money, cabinLabel, airportLocal } from '@/lib/format';
import { paxFrom, paxText } from '@/lib/flightQuery';
import type { Country, FlightDetail } from '@/lib/types';

type PaxType = 'adult' | 'child' | 'infant';
type Pax = { type: PaxType; firstName: string; lastName: string; nationality: string; passportNumber: string; dateOfBirth: string; weights: string[] };
type Errors = Record<string, string>;

function ageOn(dob: string, on: string) {
  const b = new Date(dob), d = new Date(on);
  let age = d.getUTCFullYear() - b.getUTCFullYear();
  if (d.getUTCMonth() < b.getUTCMonth() || (d.getUTCMonth() === b.getUTCMonth() && d.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

export function PassengerForm({ countries }: { countries: Country[] }) {
  const sp = useSearchParams();
  const router = useRouter();
  const pax = paxFrom(Object.fromEntries(sp.entries()));
  const cabin = sp.get('cabin') ?? 'economy';
  const ids = [sp.get('out'), sp.get('ret')].filter(Boolean) as string[];
  const [legs, setLegs] = useState<FlightDetail[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [people, setPeople] = useState<Pax[]>(() => [
    ...Array.from({ length: pax.adults }, () => 'adult' as const), ...Array.from({ length: pax.children }, () => 'child' as const), ...Array.from({ length: pax.infants }, () => 'infant' as const),
  ].map((type) => ({ type, firstName: '', lastName: '', nationality: 'EG', passportNumber: '', dateOfBirth: '', weights: [] })));
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState('');

  useEffect(() => {
    Promise.all(ids.map((id) => get<FlightDetail>(`/flights/${id}`))).then(setLegs).catch((e) => setLoadError(e instanceof ApiError ? e.message : 'Could not load the flight.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  const cabins = useMemo(() => legs?.map((l) => l.cabins.find((c) => c.category === cabin)), [legs, cabin]);
  if (loadError) return <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900">{loadError} <Link className="font-semibold underline" href="/flights">Back to search</Link></div>;
  if (!legs || !cabins) return <Skeleton rows={3} />;
  if (cabins.some((c) => !c)) return <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900">That cabin isn’t available on this flight. <Link className="font-semibold underline" href="/flights">Back to search</Link></div>;
  const cab = cabins[0]!;
  const maxBags = Math.min(...cabins.map((c) => c!.maxExtraBagsPerPassenger));
  const maxKg = Math.min(...cabins.map((c) => c!.maxExtraBaggageWeightKg || 32));
  const seatPrice = cabins.reduce((s, c) => s + c!.price, 0);
  const bagPrice = cabins.reduce((s, c) => s + c!.extraBaggagePrice, 0);
  const seats = pax.adults + pax.children;
  const bags = people.reduce((s, p) => s + p.weights.length, 0);
  const total = seatPrice * seats + seatPrice * 0.1 * pax.infants + bags * bagPrice;
  const departDate = legs[0].departure.localDateTime.slice(0, 10);
  const set = (i: number, patch: Partial<Pax>) => setPeople((o) => o.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  function validate() {
    const e: Errors = {};
    people.forEach((p, i) => {
      if (!p.firstName.trim()) e[`${i}.firstName`] = 'Enter the first name.';
      if (!p.lastName.trim()) e[`${i}.lastName`] = 'Enter the last name.';
      if (!/^[A-Za-z0-9]{5,30}$/.test(p.passportNumber.trim())) e[`${i}.passportNumber`] = '5–30 letters or digits.';
      if (!p.dateOfBirth) e[`${i}.dateOfBirth`] = 'Enter the date of birth.';
      else {
        const age = ageOn(p.dateOfBirth, departDate);
        if (age < 0) e[`${i}.dateOfBirth`] = 'Date of birth can’t be after the flight.';
        else if (p.type === 'adult' && age < 12) e[`${i}.dateOfBirth`] = 'Adults must be 12 or older on the travel date.';
        else if (p.type === 'child' && (age < 2 || age > 11)) e[`${i}.dateOfBirth`] = 'Children must be 2–11 on the travel date.';
        else if (p.type === 'infant' && age >= 2) e[`${i}.dateOfBirth`] = 'Infants must be under 2 on the travel date.';
      }
      p.weights.forEach((w, k) => { const n = Number(w); if (!w || n <= 0 || n > maxKg) e[`${i}.bag${k}`] = `1–${maxKg} kg`; });
    });
    setErrors(e);
    return !Object.keys(e).length;
  }

  async function hold(ev: React.FormEvent) {
    ev.preventDefault();
    setFail('');
    if (!validate()) { setFail('Please fix the highlighted fields.'); return; }
    setBusy(true);
    try {
      const booking = await post<{ _id: string }>('/flight-bookings/hold', {
        segments: ids.map((flightId) => ({ flightId, cabinCategory: cabin })),
        passengers: people.map((p) => ({ firstName: p.firstName.trim(), lastName: p.lastName.trim(), nationality: p.nationality, passportNumber: p.passportNumber.trim().toUpperCase(), dateOfBirth: p.dateOfBirth, passengerType: p.type, extraBags: p.weights.length, extraBaggageWeightsKg: p.weights.map(Number) })),
      });
      router.push(`/checkout/flight/${booking._id}`);
    } catch (e) {
      setFail(e instanceof ApiError ? e.message : 'Could not hold your seats. Please try again.');
      setBusy(false);
    }
  }

  return <>
    <Stepper steps={['Passengers & baggage', 'Summary & policies', 'Payment']} current={0} />
    <form onSubmit={hold} noValidate className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
      <section className="space-y-5">
        {people.map((p, i) => {
          const n = people.slice(0, i).filter((x) => x.type === p.type).length + 1;
          const label = `${p.type[0].toUpperCase()}${p.type.slice(1)} ${n}`;
          const err = (k: string) => errors[`${i}.${k}`];
          return <fieldset key={i} className={`${card} p-6`}>
            <legend className="sr-only">{label}</legend>
            <h2 className="mb-5 font-bold">{label}{i === 0 && <span className="font-normal text-slate-500"> (lead passenger)</span>}{p.type === 'infant' && <span className="font-normal text-slate-500"> · no seat, travels on an adult’s lap</span>}</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="First name" hint="As on the passport" error={err('firstName')}><input autoComplete={i === 0 ? 'given-name' : 'off'} className={input} value={p.firstName} onChange={(e) => set(i, { firstName: e.target.value })} aria-invalid={!!err('firstName')} /></Field>
              <Field label="Last name" error={err('lastName')}><input autoComplete={i === 0 ? 'family-name' : 'off'} className={input} value={p.lastName} onChange={(e) => set(i, { lastName: e.target.value })} aria-invalid={!!err('lastName')} /></Field>
              <Field label="Date of birth" hint={p.type === 'adult' ? '12 or older on the travel date' : p.type === 'child' ? 'Aged 2–11 on the travel date' : 'Under 2 on the travel date'} error={err('dateOfBirth')}><input type="date" max={departDate} className={input} value={p.dateOfBirth} onChange={(e) => set(i, { dateOfBirth: e.target.value })} aria-invalid={!!err('dateOfBirth')} /></Field>
              <Field label="Nationality"><select className={input} value={p.nationality} onChange={(e) => set(i, { nationality: e.target.value })}>{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></Field>
              <Field label="Passport number" error={err('passportNumber')}><input className={input} value={p.passportNumber} onChange={(e) => set(i, { passportNumber: e.target.value })} aria-invalid={!!err('passportNumber')} /></Field>
            </div>
            {maxBags > 0 && <div className="mt-5 rounded-xl bg-slate-50 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="flex items-center gap-2 font-semibold"><Icon name="bag" className="h-4 w-4 text-blue-600" />Extra checked bags</p><p className="text-xs text-slate-500">Included: {cab.freeBaggageAllowanceBags} × {cab.freeBaggageAllowanceKg} kg. Extra bags {money(bagPrice)} each{legs.length > 1 ? ' (both flights)' : ''}, up to {maxKg} kg, max {maxBags}.</p></div>
              <div className="flex items-center gap-3"><button type="button" aria-label={`Fewer bags for ${label}`} disabled={!p.weights.length} onClick={() => set(i, { weights: p.weights.slice(0, -1) })} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-slate-300 bg-white disabled:opacity-30">−</button><span className="w-4 text-center font-semibold" aria-live="polite">{p.weights.length}</span><button type="button" aria-label={`More bags for ${label}`} disabled={p.weights.length >= maxBags} onClick={() => set(i, { weights: [...p.weights, '23'] })} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-slate-300 bg-white disabled:opacity-30">+</button></div></div>
              {p.weights.length > 0 && <div className="mt-3 flex flex-wrap gap-3">{p.weights.map((w, k) => <Field key={k} label={`Bag ${k + 1} weight (kg)`} error={err(`bag${k}`)}><input type="number" min={1} max={maxKg} step="0.5" className={`${input} w-36`} value={w} onChange={(e) => set(i, { weights: p.weights.map((x, j) => (j === k ? e.target.value : x)) })} /></Field>)}</div>}
            </div>}
          </fieldset>;
        })}
      </section>
      <aside className={`${card} h-fit p-6 xl:sticky xl:top-24`}>
        <h2 className="font-bold">Your trip</h2>
        {legs.map((l, i) => { const d = airportLocal(l.departure.localDateTime); return <p key={l.id} className="mt-3 text-sm"><span className="font-semibold">{l.departure.airport.iataCode} → {l.arrival.airport.iataCode}</span> <span className="text-slate-500">· {i ? 'Return' : 'Outbound'} · {l.flightNumber} · {d.date} {d.time}</span></p>; })}
        <p className="mt-3 text-sm text-slate-600">{cabinLabel[cabin]} · {paxText(pax)}</p>
        <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 text-sm">
          <div className="flex justify-between"><span className="text-slate-600">Seats × {seats}</span><span>{money(seatPrice * seats)}</span></div>
          {pax.infants > 0 && <div className="flex justify-between"><span className="text-slate-600">Infants × {pax.infants} (10%)</span><span>{money(seatPrice * 0.1 * pax.infants)}</span></div>}
          <div className="flex justify-between"><span className="text-slate-600">Extra bags × {bags}</span><span>{money(bags * bagPrice)}</span></div>
          <div className="flex justify-between border-t border-slate-100 pt-3 text-lg font-bold"><span>Total</span><span className="text-blue-700">{money(total)}</span></div>
        </div>
        {fail && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-800">{fail}</p>}
        <div className="mt-6 flex gap-3"><button type="button" className={ghostButton} onClick={() => router.back()}>Back</button><button disabled={busy} className={`${blueButton} flex flex-1 items-center justify-center gap-2 disabled:opacity-60`}><Icon name="lock" className="h-4 w-4" />{busy ? 'Holding seats…' : 'Hold seats & continue'}</button></div>
        <p className="mt-3 text-xs text-slate-500">We hold your seats for 10 minutes while you review the policies and pay.</p>
      </aside>
    </form>
  </>;
}
