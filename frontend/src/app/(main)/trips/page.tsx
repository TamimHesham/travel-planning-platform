import Link from 'next/link';
import type { Metadata } from 'next';
import { Icon, PageTitle, Badge, Empty } from '@/components/ui';
import { statusTone, card, blueButton } from '@/components/styles';
import { serverGet } from '@/lib/server';
import { money, day, titleCase, cabinLabel } from '@/lib/format';

export const metadata: Metadata = { title: 'My trips' };
export const dynamic = 'force-dynamic'; // private, per-user data

type Flight = { _id: string; bookingReference: string; status: string; totalPrice: number; currency: string; refundStatus: string | null; segments: { flightNumber: string; cabinCategory: string; departureAtUtc: string }[]; passengers: unknown[] };
type Stay = { _id: string; bookingReference: string; status: string; totalPrice: number; currency: string; refundStatus: string | null; hotelName: string; checkIn: string; checkOut: string; nights: number; guests: number };
type Groups<T> = { upcoming: T[]; past: T[]; cancelled: T[]; pagination: { page: number; pages: number; total: number } };
const TABS = ['upcoming', 'past', 'cancelled'] as const;

export default async function Trips({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? '') ? (sp.tab as (typeof TABS)[number]) : 'upcoming';
  const kind = sp.kind === 'hotels' ? 'hotels' : 'flights';
  const page = Math.max(1, Number(sp.page) || 1);
  const res = kind === 'flights' ? await serverGet<Groups<Flight>>('/flight-bookings', { page }) : await serverGet<Groups<Stay>>('/hotel-bookings', { page });
  const href = (p: Record<string, string>) => `/trips?${new URLSearchParams({ tab, kind, ...p })}`;
  const items = res.ok ? res.data[tab] : [];
  return <>
    <PageTitle eyebrow="Every booking, in one place." title="My trips" aside={<Link href="/flights" className={`${blueButton} flex items-center gap-2`}><Icon name="plus" className="h-4 w-4" />Book a trip</Link>} />
    <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div className="flex gap-2" role="tablist" aria-label="Booking type">{(['flights', 'hotels'] as const).map((k) => <Link key={k} role="tab" aria-selected={kind === k} href={`/trips?${new URLSearchParams({ tab, kind: k })}`} className={`flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold ${kind === k ? 'bg-[#e9efff] text-blue-700' : 'text-slate-600 hover:bg-slate-200/70'}`}><Icon name={k === 'flights' ? 'plane' : 'hotel'} className="h-4 w-4" />{k === 'flights' ? 'Flights' : 'Hotel reservations'}</Link>)}</div>
    </div>
    <div className="mb-5 flex gap-5 border-b border-slate-200" role="tablist" aria-label="Booking status">{TABS.map((t) => <Link key={t} role="tab" aria-selected={tab === t} href={href({ tab: t })} className={`min-h-11 border-b-2 px-1 pb-3 font-semibold ${tab === t ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-600 hover:text-blue-600'}`}>{titleCase(t)}{res.ok ? <span className="ml-1.5 text-xs text-slate-400">{res.data[t].length}</span> : null}</Link>)}</div>
    {!res.ok ? <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900">{res.message}</div>
      : !items.length ? <Empty icon={kind === 'flights' ? 'plane' : 'hotel'} title={`No ${tab} ${kind === 'flights' ? 'flights' : 'stays'}.`} body={tab === 'upcoming' ? 'When you book, your trips will show up here.' : 'Nothing here yet.'} action={tab === 'upcoming' ? <Link href={kind === 'flights' ? '/flights' : '/hotels'} className={`${blueButton} inline-flex items-center`}>Start exploring</Link> : undefined} />
      : <div className="space-y-4">{items.map((b) => {
        const f = kind === 'flights' ? (b as Flight) : null, h = kind === 'hotels' ? (b as Stay) : null;
        return <Link key={b._id} href={`/trips/${kind === 'flights' ? 'flight' : 'hotel'}/${b._id}`} className={`${card} grid items-center gap-4 p-5 transition-shadow hover:shadow-md sm:grid-cols-[auto_1fr_auto]`}>
          <span className="rounded-xl bg-blue-50 p-3 text-blue-600"><Icon name={f ? 'plane' : 'hotel'} className="h-6 w-6" /></span>
          <div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold">{f ? f.segments.map((s) => s.flightNumber).join(' + ') : h!.hotelName}</h2><Badge tone={statusTone(b.status)}>{titleCase(b.status)}</Badge>{b.refundStatus && <Badge tone="purple">Refund {titleCase(b.refundStatus)}</Badge>}</div>
            <p className="mt-1 text-sm text-slate-600">{f ? `${day(f.segments[0]?.departureAtUtc)} · ${cabinLabel[f.segments[0]?.cabinCategory] ?? ''} · ${f.passengers.length} passenger${f.passengers.length === 1 ? '' : 's'}` : `${day(h!.checkIn)} → ${day(h!.checkOut)} · ${h!.nights} night${h!.nights === 1 ? '' : 's'} · ${h!.guests} guest${h!.guests === 1 ? '' : 's'}`}</p>
            <p className="mt-1 text-xs text-slate-500">{b.bookingReference}</p></div>
          <div className="text-right"><strong className="text-xl">{money(b.totalPrice, b.currency)}</strong><p className="mt-1 flex items-center justify-end gap-1 text-sm font-semibold text-blue-600">Details<Icon name="arrow" className="h-4 w-4" /></p></div>
        </Link>; })}</div>}
    {res.ok && res.data.pagination.pages > 1 && <nav className="mt-5 flex items-center justify-between text-sm text-slate-600" aria-label="Pagination"><span>Page {page} of {res.data.pagination.pages}</span><div className="flex gap-2">{page > 1 && <Link className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold" href={href({ page: String(page - 1) })}>Previous</Link>}{page < res.data.pagination.pages && <Link className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold" href={href({ page: String(page + 1) })}>Next</Link>}</div></nav>}
  </>;
}
