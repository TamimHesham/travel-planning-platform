'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/ui';
import { card, blueButton } from '@/components/styles';
import { useAuth } from '@/components/providers';
import { money, cabinLabel } from '@/lib/format';
import { paxText } from '@/lib/flightQuery';
import type { Cabin } from '@/lib/types';

type Leg = { cabins: Cabin[] };
export function CabinPicker({ legs, pax, initial, bookHref }: { legs: Leg[]; pax: { adults: number; children: number; infants: number }; initial: string; bookHref: string }) {
  const { user } = useAuth();
  const seats = pax.adults + pax.children;
  const categories = legs[0].cabins.map((c) => c.category).filter((cat) => legs.every((l) => l.cabins.some((c) => c.category === cat)));
  const fits = (cat: string) => legs.every((l) => (l.cabins.find((c) => c.category === cat)?.availableSeats ?? 0) >= seats);
  const [cabin, setCabin] = useState(categories.includes(initial) && fits(initial) ? initial : categories.find(fits) ?? '');
  const perPerson = (cat: string) => legs.reduce((s, l) => s + (l.cabins.find((c) => c.category === cat)?.price ?? 0), 0);
  const total = cabin ? perPerson(cabin) * seats + perPerson(cabin) * 0.1 * pax.infants : 0;
  const href = `${bookHref}&cabin=${cabin}`;
  return <>
    <div className={`${card} p-6`}><h2 className="font-bold">Choose a cabin</h2><p className="mt-1 text-sm text-slate-600">{seats} seat{seats > 1 ? 's' : ''} needed{pax.infants ? ` · ${pax.infants} infant${pax.infants > 1 ? 's' : ''} on a lap` : ''}{legs.length > 1 ? ' · same cabin on both flights' : ''}.</p>
      <div className="mt-4 space-y-3" role="radiogroup" aria-label="Cabin">{categories.map((cat) => { const c = legs[0].cabins.find((x) => x.category === cat)!; const on = cabin === cat, soldOut = !fits(cat); const left = Math.min(...legs.map((l) => l.cabins.find((x) => x.category === cat)!.availableSeats));
        return <button key={cat} role="radio" aria-checked={on} disabled={soldOut} onClick={() => setCabin(cat)} className={`grid w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-3 rounded-2xl border-2 p-4 text-left disabled:cursor-not-allowed disabled:opacity-50 ${on ? 'border-blue-600 bg-blue-50/50' : 'border-slate-200 hover:border-slate-300'}`}>
          <div><p className="font-bold">{cabinLabel[cat] ?? cat}</p><p className="mt-1 flex flex-wrap items-center gap-3 text-sm text-slate-600"><span className="flex items-center gap-1"><Icon name="bag" className="h-3.5 w-3.5" />{c.freeBaggageAllowanceBags} × {c.freeBaggageAllowanceKg} kg included · extra bag {money(c.extraBaggagePrice)}</span><span>{soldOut ? 'Not enough seats' : `${left} seats left`}</span></p></div>
          <p className="text-right"><strong className="text-xl">{money(perPerson(cat))}</strong><span className="block text-xs text-slate-500">per seat{legs.length > 1 ? ' · both flights' : ''}</span></p></button>; })}</div>
    </div>
    <div className={`${card} p-6`}><div className="flex items-end justify-between gap-3"><span className="text-slate-600">{cabin ? cabinLabel[cabin] : 'No cabin'} · {paxText(pax)}</span><strong className="text-3xl">{money(total)}</strong></div>
      <p className="mt-2 text-xs text-slate-500">Children pay the full seat price. Infants pay 10% and don’t take a seat. Extra bags are added on the next step.</p>
      {!cabin ? <p className="mt-5 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">No cabin has enough seats for your group.</p>
        : user?.role === 'traveler' ? <Link href={href} className={`${blueButton} mt-5 flex w-full items-center justify-center`}>Continue to passengers</Link>
        : user ? <p className="mt-5 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Only traveller accounts can book flights.</p>
        : <Link href={`/login?next=${encodeURIComponent(href)}`} className={`${blueButton} mt-5 flex w-full items-center justify-center`}>Sign in to book</Link>}
      <p className="mt-3 flex items-center gap-2 text-xs text-slate-500"><Icon name="clock" className="h-3.5 w-3.5" />Seats are held for 10 minutes while you pay.</p>
    </div>
  </>;
}
