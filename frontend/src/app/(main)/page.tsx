import Link from 'next/link';
import { Icon, PageTitle, SectionHead, Badge } from '@/components/ui';
import { card } from '@/components/styles';
import { TripSearch } from '@/components/search/TripSearch';
import { referenceData } from '@/lib/reference';
import { serverGet, sessionRole } from '@/lib/server';
import { money, day } from '@/lib/format';

export const dynamic = 'force-dynamic'; // personalised: shows the signed-in traveller's next trip

type Booking = { _id: string; bookingReference: string; status: string; totalPrice: number; segments: { flightNumber: string; departureAtUtc: string }[] };
type Me = { firstName: string };

const CITY_TONES = ['from-sky-700 to-blue-500', 'from-amber-600 to-orange-400', 'from-emerald-700 to-teal-500', 'from-indigo-700 to-violet-500', 'from-rose-700 to-pink-500', 'from-slate-700 to-slate-500', 'from-cyan-700 to-sky-500', 'from-fuchsia-700 to-purple-500'];

export default async function Discover() {
  const { airports, cities, countries } = await referenceData();
  const role = await sessionRole();
  const [me, bookings, attractions] = await Promise.all([
    role ? serverGet<Me>('/auth/me') : null,
    role === 'traveler' ? serverGet<{ upcoming: Booking[] }>('/flight-bookings') : null,
    serverGet<{ items: { attraction_id: string; name: string; city_id: string }[] }>('/reference-data/attractions', { page: 1 }),
  ]);
  const name = me?.ok ? me.data.firstName : null;
  const next = bookings?.ok ? bookings.data.upcoming.find((b) => b.status === 'confirmed') : undefined;
  const sights = attractions.ok ? attractions.data.items : [];
  return <>
    <PageTitle eyebrow="A little curiosity. A whole world of possibilities." title={name ? `Where to next, ${name}?` : 'Where to next?'} accent />
    <section className="relative h-76 overflow-hidden rounded-[22px] bg-sky-800 md:h-79" aria-label="Featured destination: Amalfi Coast">
      <img src="/images/amalfi-coast.jpg" alt="The sunlit Amalfi Coast with colorful seaside villages and blue Mediterranean water" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#052943]/80 via-[#064367]/25 to-transparent" />
      <div className="relative px-7 py-7 text-white md:px-9 md:py-8"><p className="mb-3 text-xs font-semibold tracking-[2px]">LESS ROUTINE. MORE ROAMING.</p><h2 className="max-w-xl text-[39px] leading-[1.13] font-semibold tracking-[-1.5px] md:text-[48px]">Somewhere new.<br />Something unforgettable.</h2><p className="mt-4 max-w-sm text-sm leading-relaxed">Find your perfect flight, your favorite little place, and a thousand reasons to get going.</p></div>
      <span className="absolute right-6 bottom-6 hidden items-center gap-2 rounded-full border border-white/40 bg-slate-900/40 px-3 py-2 text-xs text-white md:flex"><Icon name="map" className="h-3.5 w-3.5" />Amalfi Coast, Italy</span>
    </section>
    <TripSearch airports={airports} cities={cities} />
    <section className="mt-8">
      <SectionHead title="Find a place that feels like you" sub="Every destination we fly to and stay in." action={<Link href="/explore" className="flex min-h-11 items-center gap-2 font-semibold text-blue-600">Explore public itineraries<Icon name="arrow" className="h-4 w-4" /></Link>} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{cities.map((c, i) => {
        const country = countries.find((n) => n.code === c.country_code)?.name ?? c.country_code;
        const sight = sights.find((s) => s.city_id === c.city_id)?.name;
        return <article key={c.city_id} className={`${card} group p-2.5 transition-all hover:-translate-y-1 hover:shadow-lg motion-reduce:transform-none`}>
          <div className={`relative flex h-36 items-end overflow-hidden rounded-xl bg-gradient-to-br ${CITY_TONES[i % CITY_TONES.length]} p-4 text-white`}><Icon name="globe" className="absolute -top-4 -right-4 h-28 w-28 opacity-20" /><span className="text-2xl font-bold tracking-tight">{c.name}</span></div>
          <div className="px-1.5 pt-3 pb-2"><p className="flex items-center gap-1 text-sm text-slate-600"><Icon name="map" className="h-3.5 w-3.5" />{country}</p>{sight && <p className="mt-1 truncate text-xs text-slate-500">Don’t miss: {sight}</p>}
            <div className="mt-3 flex gap-2"><Link href={`/hotels?city=${encodeURIComponent(c.name)}`} className="flex min-h-9 items-center gap-1 rounded-lg bg-blue-50 px-3 text-sm font-semibold text-blue-700"><Icon name="hotel" className="h-3.5 w-3.5" />Stays</Link>{airports.some((a) => a.city === c.city_id) && <Link href={`/flights?to=${airports.find((a) => a.city === c.city_id)!.iataCode}`} className="flex min-h-9 items-center gap-1 rounded-lg bg-slate-100 px-3 text-sm font-semibold text-slate-700"><Icon name="plane" className="h-3.5 w-3.5" />Flights</Link>}</div></div>
        </article>;
      })}</div>
    </section>
    <div className="mt-7 grid gap-5 xl:grid-cols-[1.35fr_1fr]">
      <section className={`${card} p-5`}><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">Your next adventure</h2><Link href={role ? '/trips' : '/login?next=/trips'} className="flex min-h-11 items-center gap-2 font-semibold text-blue-600">My trips<Icon name="arrow" className="h-4 w-4" /></Link></div>
        {next ? <div><Badge tone="green">CONFIRMED · {next.bookingReference}</Badge><h3 className="mt-2 text-lg font-bold">{next.segments.map((s) => s.flightNumber).join(' + ')}</h3><p className="mt-1 text-sm text-slate-600">Departs {day(next.segments[0]?.departureAtUtc)} · {money(next.totalPrice)}</p><Link href={`/trips/flight/${next._id}`} className="mt-2 flex min-h-8 items-center gap-2 font-semibold text-blue-600">View booking<Icon name="arrow" className="h-4 w-4" /></Link></div>
          : <div><span className="text-xs font-medium text-blue-700">A LITTLE INSPIRATION</span><h3 className="mt-1 text-lg font-bold">A few days in Dubai?</h3><p className="mt-1 text-sm text-slate-600">Sky-high views. Endless possibilities.</p><Link href="/flights?from=CAI&to=DXB" className="mt-2 flex min-h-8 items-center gap-2 font-semibold text-blue-600">Let’s make it happen<Icon name="arrow" className="h-4 w-4" /></Link></div>}
      </section>
      <section className="relative flex flex-col justify-center overflow-hidden rounded-2xl bg-[#eaf0ff] p-6"><div className="absolute -right-8 bottom-2 rotate-[-25deg] text-blue-200"><Icon name="route" className="h-40 w-40" /></div><div className="relative"><span className="rounded-md bg-white px-2 py-1 text-xs font-bold tracking-wider text-blue-700">PLAN IT YOUR WAY</span><h2 className="mt-3 text-2xl font-bold tracking-tight">Day by day.<br />Budget included.</h2><Link href={role === 'traveler' ? '/itineraries' : '/explore'} className="mt-3 flex min-h-11 items-center gap-2 font-semibold text-blue-700">Start an itinerary<Icon name="arrow" className="h-4 w-4" /></Link></div></section>
    </div>
  </>;
}
