import Link from 'next/link';
import type { Metadata } from 'next';
import { Icon, PageTitle, Empty } from '@/components/ui';
import { card, input, blueButton } from '@/components/styles';
import { serverGet } from '@/lib/server';
import { referenceData } from '@/lib/reference';
import { day } from '@/lib/format';
import type { Itinerary } from '@/lib/types';

export const metadata: Metadata = { title: 'Public itineraries' };
export const dynamic = 'force-dynamic'; // search results depend on the query string

export default async function Explore({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { countries, cities } = await referenceData();
  const page = Math.max(1, Number(sp.page) || 1);
  const bad = sp.minDays && sp.maxDays && Number(sp.minDays) > Number(sp.maxDays);
  const res = bad ? null : await serverGet<{ items: Itinerary[]; total: number; totalPages: number }>('/itineraries/public/search', { q: sp.q || undefined, country: sp.country || undefined, city: sp.city || undefined, minDays: sp.minDays || undefined, maxDays: sp.maxDays || undefined, page });
  const name = (code: string) => countries.find((c) => c.code === code)?.name ?? code;
  const href = (p: number) => `/explore?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v) as [string, string][]), page: String(p) })}`;
  return <>
    <PageTitle eyebrow="Plans from travellers like you. Copy one and make it yours." title="Public itineraries" />
    <form className={`${card} mb-6 grid gap-3 p-4 md:grid-cols-[2fr_1fr_1fr_0.7fr_0.7fr_auto]`} role="search">
      <input name="q" defaultValue={sp.q} placeholder="Search by keyword" aria-label="Keyword" className={input} />
      <select name="country" defaultValue={sp.country ?? ''} aria-label="Country" className={input}><option value="">Any country</option>{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
      <select name="city" defaultValue={sp.city ?? ''} aria-label="City" className={input}><option value="">Any city</option>{cities.map((c) => <option key={c.city_id} value={c.name}>{c.name}</option>)}</select>
      <input name="minDays" type="number" min={1} max={60} defaultValue={sp.minDays} placeholder="Min days" aria-label="Minimum days" className={input} />
      <input name="maxDays" type="number" min={1} max={60} defaultValue={sp.maxDays} placeholder="Max days" aria-label="Maximum days" className={`${input} ${bad ? 'border-rose-400' : ''}`} />
      <button className={`${blueButton} flex items-center justify-center gap-2`}><Icon name="search" className="h-4 w-4" />Search</button>
    </form>
    {bad ? <p role="alert" className="rounded-xl bg-rose-50 p-4 font-medium text-rose-800">Minimum days can’t be more than maximum days.</p>
      : !res?.ok ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-800">{res?.message}</p>
      : !res.data.items.length ? <Empty icon="compass" title="No public itineraries match." body="Try fewer filters — or make one of yours public to inspire others." />
      : <><p className="mb-4 text-slate-600">{res.data.total} itinerar{res.data.total === 1 ? 'y' : 'ies'}</p><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{res.data.items.map((it) => <Link key={it._id} href={`/explore/${it._id}`} className={`${card} block p-5 transition-shadow hover:shadow-md`}>
        <h2 className="text-lg font-bold">{it.title}</h2><p className="mt-2 text-sm text-slate-600">{it.countries.map(name).join(', ')} · {it.days.length} day{it.days.length === 1 ? '' : 's'}</p>
        <p className="mt-1 flex items-center gap-1 text-sm text-slate-500"><Icon name="map" className="h-3.5 w-3.5" />{[...new Set(it.days.map((d) => d.city))].join(' → ') || 'No days yet'}</p><p className="mt-3 text-xs text-slate-400">Starts {day(it.startDate)}</p></Link>)}</div>
        {res.data.totalPages > 1 && <nav className="mt-5 flex items-center justify-between text-sm" aria-label="Pagination"><span>Page {page} of {res.data.totalPages}</span><div className="flex gap-2">{page > 1 && <Link className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold" href={href(page - 1)}>Previous</Link>}{page < res.data.totalPages && <Link className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold" href={href(page + 1)}>Next</Link>}</div></nav>}</>}
  </>;
}
