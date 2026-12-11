import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Icon, Badge, SectionHead } from '@/components/ui';
import { card } from '@/components/styles';
import { HotelPhoto } from '@/components/HotelPhoto';
import { RoomPicker, type Room } from './RoomPicker';
import { HotelReviews, type Review } from './HotelReviews';
import { serverGet } from '@/lib/server';
import { day } from '@/lib/format';
import { readHotelQuery, nightsBetween, stayParams } from '@/lib/hotelQuery';
import type { SP } from '@/lib/flightQuery';
import type { Hotel } from '@/lib/types';

export const metadata: Metadata = { title: 'Hotel' };
export const dynamic = 'force-dynamic';


export default async function HotelPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const { id } = await params;
  const sp = await searchParams;
  const q = readHotelQuery(sp);
  const rpage = Math.max(1, Number(sp.rpage) || 1);
  const [h, avail, rev] = await Promise.all([
    serverGet<Hotel>(`/hotels/${id}`),
    serverGet<Room[]>(`/hotels/${id}/availability`, { checkIn: q.checkIn, checkOut: q.checkOut }),
    serverGet<{ data: Review[]; pagination: { page: number; pages: number; total: number } }>(`/hotels/${id}/reviews`, { page: rpage }),
  ]);
  if (!h.ok) { if (h.status === 404 || h.status === 400) notFound(); throw new Error(h.message); }
  const hotel = h.data;
  const nights = nightsBetween(q.checkIn, q.checkOut);
  const reviews = rev.ok ? rev.data : null;
  const tiers = [...hotel.policy.cancellationTiers].sort((a, b) => (b.daysBeforeCheckIn ?? 0) - (a.daysBeforeCheckIn ?? 0));
  const back = new URLSearchParams({ city: hotel.city, ...Object.fromEntries(stayParams(q)) });
  return <>
    <Link href={`/hotels?${back}`} className="mb-4 flex min-h-11 w-fit items-center gap-2 font-semibold text-blue-600"><Icon name="arrow" className="h-4 w-4 rotate-180" />Back to stays</Link>
    <div className="grid h-80 grid-cols-4 grid-rows-2 gap-3 overflow-hidden rounded-[22px]">
      <HotelPhoto src={hotel.photos[0]} alt={hotel.name} className="col-span-4 row-span-2 h-full w-full md:col-span-2" />
      {[1, 2, 3, 4].map((i) => <HotelPhoto key={i} src={hotel.photos[i]} alt={`${hotel.name} photo ${i + 1}`} className="hidden h-full w-full md:flex" />)}
    </div>
    <div className="mt-6 flex flex-wrap items-start justify-between gap-4"><div><div className="text-amber-500" aria-label={`${hotel.starRating} star hotel`}>{'★'.repeat(hotel.starRating)}</div><h1 className="mt-1 text-3xl font-bold tracking-[-1px]">{hotel.name}</h1><p className="mt-2 flex items-center gap-1 text-slate-600"><Icon name="map" className="h-4 w-4" />{hotel.address}, {hotel.city}, {hotel.country}</p><p className="mt-3 max-w-2xl text-slate-600">{hotel.description}</p><div className="mt-3 flex flex-wrap gap-2">{hotel.amenities.map((a) => <Badge key={a} tone="slate">{a}</Badge>)}</div></div>
      <p className="text-sm">{hotel.averageRating !== null && hotel.ratingCount ? <><strong className="rounded-md bg-blue-600 px-2 py-1 text-white">{hotel.averageRating.toFixed(1)}</strong> <span className="text-slate-600">average · {hotel.ratingCount} rating{hotel.ratingCount === 1 ? '' : 's'}</span></> : <span className="text-slate-500">No ratings yet</span>}</p></div>
    <div className="mt-7"><SectionHead title="Rooms free for your dates" sub={`${day(q.checkIn)} → ${day(q.checkOut)} · ${nights} night${nights > 1 ? 's' : ''}. Pick one or more — they’re booked together in one reservation.`} />
      {!hotel.isActive ? <p className="rounded-xl bg-rose-50 p-4 text-rose-800">This hotel isn’t taking bookings right now.</p> : avail.ok ? <RoomPicker hotelId={hotel._id} rooms={avail.data} checkIn={q.checkIn} checkOut={q.checkOut} nights={nights} wantRooms={q.rooms} guests={q.guests} /> : <p role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-800">{avail.message}</p>}</div>
    <div className="mt-8 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
      <HotelReviews hotelId={id} reviews={reviews} rpage={rpage} stay={stayParams(q).toString()} />
      <aside className={`${card} h-fit p-6`}><h2 className="flex items-center gap-2 font-bold"><Icon name="shield" className="h-4 w-4 text-blue-600" />Hotel policies</h2>
        <p className="mt-3 text-slate-600">Check-in from <strong className="text-[#17223b]">{hotel.policy.checkInTime}</strong> · check-out until <strong className="text-[#17223b]">{hotel.policy.checkOutTime}</strong></p>
        <ul className="mt-3 space-y-2 text-slate-600">{tiers.map((t) => <li key={t.daysBeforeCheckIn} className="flex justify-between gap-3"><span>{t.daysBeforeCheckIn}+ days before check-in</span><strong className="text-[#17223b]">{t.refundPercentage}% refund</strong></li>)}<li className="flex justify-between gap-3"><span>Later than that</span><strong className="text-[#17223b]">No refund</strong></li></ul>
        {hotel.policy.houseRules.length > 0 && <><p className="mt-4 font-semibold">House rules</p><ul className="mt-1 list-disc pl-5 text-slate-600">{hotel.policy.houseRules.map((r) => <li key={r}>{r}</li>)}</ul></>}</aside>
    </div>
  </>;
}
