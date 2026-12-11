import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Icon, PageTitle } from '@/components/ui';
import { card } from '@/components/styles';
import { CabinPicker } from './CabinPicker';
import { serverGet, publicGet } from '@/lib/server';
import { airportLocal, duration } from '@/lib/format';
import { paxFrom, paxParams, type SP } from '@/lib/flightQuery';
import type { FlightDetail, Tier } from '@/lib/types';

export const metadata: Metadata = { title: 'Flight details' };
export const dynamic = 'force-dynamic'; // seat availability changes constantly

function LegView({ f, label, back }: { f: FlightDetail; label: string; back?: boolean }) {
  const d = airportLocal(f.departure.localDateTime), a = airportLocal(f.arrival.localDateTime);
  return <div className={back ? 'mt-6 border-t border-slate-100 pt-6' : ''}>
    <p className="flex items-center gap-2 font-semibold"><Icon name="plane" className={`h-4 w-4 text-blue-600 ${back ? 'rotate-180' : ''}`} />{label} · {f.airline.name} {f.flightNumber} <span className="font-normal text-slate-500">· {d.date}</span></p>
    <div className="mt-4 grid grid-cols-[auto_1fr_auto] items-center gap-6"><div><p className="text-3xl font-bold">{d.time}</p><p className="mt-1 text-xs text-slate-600">{f.departure.airport.iataCode} · {f.departure.airport.name}<br />{f.departure.airport.timeZone}</p></div>
      <div className="text-center text-xs text-slate-600">{duration(f.durationMinutes)}<div className="my-2 flex items-center text-blue-600"><span className="h-px flex-1 bg-blue-200" /><Icon name="plane" className="mx-2 h-4 w-4" /><span className="h-px flex-1 bg-blue-200" /></div>Non-stop</div>
      <div className="text-right"><p className="text-3xl font-bold">{a.time}</p><p className="mt-1 text-xs text-slate-600">{f.arrival.airport.iataCode} · {f.arrival.airport.name} · {a.date}<br />{f.arrival.airport.timeZone}</p></div></div>
  </div>;
}

export default async function FlightPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const { id } = await params;
  const sp = await searchParams;
  const pax = paxFrom(sp);
  const [out, back] = await Promise.all([serverGet<FlightDetail>(`/flights/${id}`), sp.ret ? serverGet<FlightDetail>(`/flights/${sp.ret}`) : null]);
  if (!out.ok) { if (out.status === 404 || out.status === 400) notFound(); throw new Error(out.message); }
  const f = out.data, r = back?.ok ? back.data : null;
  const policy = await publicGet<{ tiers: Tier[] } | null>(`/airlines/${f.airline._id}/public-cancellation-policy`, 300);
  const tiers = (policy.ok && policy.data?.tiers) || [];
  const bookHref = `/flights/book?out=${f.id}${r ? `&ret=${r.id}` : ''}&${(() => { const p = paxParams(pax); p.delete('cabin'); return p; })()}`;
  const closed = f.status && f.status !== 'scheduled';
  return <>
    <Link href={`/flights?from=${f.departure.airport.iataCode}&to=${f.arrival.airport.iataCode}&depart=${f.departure.localDateTime.slice(0, 10)}${r ? `&trip=round_trip&ret=${r.departure.localDateTime.slice(0, 10)}` : '&trip=one_way'}&${paxParams(pax)}`} className="mb-4 flex min-h-11 w-fit items-center gap-2 font-semibold text-blue-600"><Icon name="arrow" className="h-4 w-4 rotate-180" />Back to results</Link>
    <PageTitle eyebrow={`${f.airline.name} · ${f.flightNumber}${r ? ` + ${r.flightNumber}` : ''}`} title="Flight details" />
    {closed && <p role="alert" className="mb-5 rounded-xl bg-rose-50 p-4 font-semibold text-rose-800">This flight is {f.status} and can’t be booked.</p>}
    <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
      <section className="space-y-5">
        <div className={`${card} p-6`}><LegView f={f} label="Outbound" />{r && <LegView f={r} label="Return" back />}<p className="mt-4 text-xs text-slate-500">All times are local to each airport.</p></div>
        {!closed && <CabinPicker legs={r ? [f, r] : [f]} pax={pax} initial={pax.cabin} bookHref={bookHref} />}
      </section>
      <aside className="space-y-5">
        <div className={`${card} p-6`}><h2 className="flex items-center gap-2 font-bold"><Icon name="shield" className="h-4 w-4 text-blue-600" />{f.airline.name} cancellation policy</h2>
          {tiers.length ? <ul className="mt-3 space-y-2 text-slate-600">{[...tiers].sort((a, b) => (b.daysBeforeDeparture ?? 0) - (a.daysBeforeDeparture ?? 0)).map((t) => <li key={t.daysBeforeDeparture} className="flex justify-between gap-3"><span>{t.daysBeforeDeparture}+ days before departure</span><strong className="text-[#17223b]">{t.refundPercentage}% refund</strong></li>)}<li className="flex justify-between gap-3"><span>Later than that</span><strong className="text-[#17223b]">No refund</strong></li></ul>
            : <p className="mt-3 text-slate-600">This airline hasn’t published a cancellation policy, so cancelled bookings aren’t refunded.</p>}
          {r && <p className="mt-3 text-xs text-slate-500">Round trips are cancelled as a whole, based on the outbound departure.</p>}</div>
      </aside>
    </div>
  </>;
}
