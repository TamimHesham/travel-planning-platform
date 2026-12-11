import Link from 'next/link';
import type { Metadata } from 'next';
import { Icon, PageTitle, Badge, Empty } from '@/components/ui';
import { card, blueButton } from '@/components/styles';
import { HotelPhoto } from '@/components/HotelPhoto';
import { TripSearch } from '@/components/search/TripSearch';
import { HotelFilters, HotelSort } from './HotelFilters';
import { referenceData } from '@/lib/reference';
import { serverGet } from '@/lib/server';
import { money } from '@/lib/format';
import { readHotelQuery, nightsBetween, stayParams } from '@/lib/hotelQuery';
import type { SP } from '@/lib/flightQuery';
import type { Hotel } from '@/lib/types';

export const metadata: Metadata = { title: 'Hotels' };
export const dynamic = 'force-dynamic'; // availability depends on live holds and bookings

export default async function HotelsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const q = readHotelQuery(sp);
  const { airports, cities } = await referenceData();
  const sort = ['price', 'price_desc', 'rating'].includes(sp.sort ?? '') ? sp.sort! : 'price';
  const nights = nightsBetween(q.checkIn, q.checkOut);
  const res = await serverGet<{ data: Hotel[]; pagination: { total: number; pages: number; page: number } }>('/hotels', {
    city: q.city, checkIn: q.checkIn, checkOut: q.checkOut, guests: q.guests, numberOfRooms: q.rooms, minPrice: sp.minPrice, maxPrice: sp.maxPrice, minAverageRating: sp.minRating,
    sortBy: sort === 'rating' ? 'averageRating' : 'pricePerNight', sortOrder: sort === 'price' ? 'asc' : 'desc', page: Number(sp.page) || 1, limit: 10,
  });
  const hotels = res.ok ? res.data.data : [];
  const pg = res.ok ? res.data.pagination : null;
  const stay = stayParams(q);
  const pageHref = (n: number) => { const p = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]); p.set('page', String(n)); return `/hotels?${p}`; };
  return <>
    <PageTitle eyebrow="A little curiosity. A whole world of possibilities." title="Find your home, away from home." />
    <TripSearch compact initialTab="hotels" airports={airports} cities={cities} hotel={q} />
    <div className="mt-7 grid gap-6 lg:grid-cols-[260px_1fr]">
      <HotelFilters key={`${sp.minPrice}-${sp.maxPrice}`} />
      <section aria-live="polite">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-xl font-bold">Stays in {q.city}</h2><p className="mt-2 text-slate-600">{pg?.total ?? 0} hotel{pg?.total === 1 ? '' : 's'} · {nights} night{nights > 1 ? 's' : ''} · {q.guests} guest{q.guests > 1 ? 's' : ''} · {q.rooms} room{q.rooms > 1 ? 's' : ''}</p></div><HotelSort value={sort} /></div>
        {!res.ok ? <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900">{res.message}</div>
          : hotels.length ? <div className="space-y-4">{hotels.map((h) => <article key={h._id} className={`${card} grid gap-5 p-3 sm:grid-cols-[240px_1fr_auto]`}>
            <HotelPhoto src={h.photos[0]} alt={h.name} className="h-44 w-full rounded-xl" />
            <div className="py-2"><div className="text-amber-500" aria-label={`${h.starRating} star hotel`}>{'★'.repeat(h.starRating)}</div><h3 className="mt-1 text-lg font-bold">{h.name}</h3><p className="mt-1 flex items-center gap-1 text-slate-600"><Icon name="map" className="h-3.5 w-3.5" />{h.city}, {h.country}</p>
              <div className="mt-3 flex flex-wrap gap-2">{h.amenities.slice(0, 5).map((a) => <Badge key={a} tone="slate">{a}</Badge>)}</div>
              <p className="mt-3 text-sm">{h.averageRating !== null && h.ratingCount ? <><strong className="rounded-md bg-blue-600 px-1.5 py-0.5 text-white">{h.averageRating.toFixed(1)}</strong> <span className="text-slate-600">· {h.ratingCount} rating{h.ratingCount === 1 ? '' : 's'}</span></> : <span className="text-slate-500">No ratings yet</span>}</p></div>
            <div className="flex flex-col items-end justify-end p-3"><div className="text-right"><p className="text-xs text-slate-500">from</p><p><strong className="text-2xl">{money(h.startingPrice)}</strong><span className="text-xs text-slate-600"> / night</span></p>{h.startingPrice ? <p className="text-xs text-slate-500">{money(h.startingPrice * nights)} for {nights} night{nights > 1 ? 's' : ''}</p> : null}<Link className={`${blueButton} mt-3 inline-flex items-center`} href={`/hotels/${h._id}?${stay}`}>See rooms</Link></div></div>
          </article>)}
            {pg && pg.pages > 1 && <nav className="flex items-center justify-between text-sm text-slate-600" aria-label="Pagination"><span>Page {pg.page} of {pg.pages}</span><div className="flex gap-2">{pg.page > 1 && <Link className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold" href={pageHref(pg.page - 1)}>Previous</Link>}{pg.page < pg.pages && <Link className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold" href={pageHref(pg.page + 1)}>Next</Link>}</div></nav>}
          </div>
          : <Empty icon="hotel" title="No hotels found." body={`No hotel in ${q.city} has ${q.rooms} room${q.rooms > 1 ? 's' : ''} free for all ${nights} nights that fit ${q.guests} guest${q.guests > 1 ? 's' : ''}. Try other dates, fewer filters or another city.`} />}
      </section>
    </div>
  </>;
}
