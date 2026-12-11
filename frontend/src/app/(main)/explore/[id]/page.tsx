import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Icon } from '@/components/ui';
import { card } from '@/components/styles';
import { publicGet } from '@/lib/server';
import { day, money, titleCase } from '@/lib/format';
import { CloneButton } from './CloneButton';
import { AdminModerate } from '@/components/AdminModerate';
import { ReportButton } from '@/components/ReportButton';
import type { Itinerary } from '@/lib/types';

/** ISR: public itineraries are read far more than they change, so the page is cached and rebuilt at most once a minute. */
export const revalidate = 60;
/** No pages are pre-built; each one is generated on its first visit, then cached and revalidated (on-demand ISR). */
export function generateStaticParams() { return []; }

type Author = { author: { _id: string; firstName: string; lastName: string } };
type Pub = Itinerary & { originalAuthorId?: string };

async function load(id: string) { return publicGet<Pub>(`/itineraries/public/${id}`, 60); }

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const r = await load((await params).id);
  return { title: r.ok ? r.data.title : 'Itinerary' };
}

export default async function PublicItinerary({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await load(id);
  if (!r.ok) notFound();
  const it = r.data;
  const [owner, original] = await Promise.all([
    publicGet<Author>(`/authors/${it.ownerId}`, 300),
    it.originalAuthorId && it.originalAuthorId !== it.ownerId ? publicGet<Author>(`/authors/${it.originalAuthorId}`, 300) : null,
  ]);
  const totals: Record<string, number> = {};
  for (const b of it.budgetEntries ?? []) totals[b.currency] = (totals[b.currency] ?? 0) + b.amount;
  for (const t of it.transportCosts ?? []) totals[t.currency] = (totals[t.currency] ?? 0) + t.amount;
  for (const d of it.days) for (const a of d.activities) if (a.cost) totals[a.currency ?? 'EGP'] = (totals[a.currency ?? 'EGP'] ?? 0) + a.cost;
  const who = (a: Author | null | undefined) => (a ? `${a.author.firstName} ${a.author.lastName}` : 'a traveller');
  return <>
    <Link href="/explore" className="mb-4 flex min-h-11 w-fit items-center gap-2 font-semibold text-blue-600"><Icon name="arrow" className="h-4 w-4 rotate-180" />Public itineraries</Link>
    <div className="mb-7 flex flex-wrap items-start justify-between gap-4"><div><p className="mb-1.5 text-sm text-slate-600">By {owner.ok ? <Link className="font-semibold text-blue-600" href={`/authors/${it.ownerId}`}>{who(owner.data)}</Link> : 'a traveller'}{original?.ok && <> · based on a plan by <Link className="font-semibold text-blue-600" href={`/authors/${it.originalAuthorId}`}>{who(original.data)}</Link></>} · {it.days.length} day{it.days.length === 1 ? '' : 's'} from {day(it.startDate)}</p><h1 className="text-3xl font-bold tracking-[-1px]">{it.title}</h1></div>
      <div className="flex flex-wrap gap-3"><CloneButton id={id} ownerId={it.ownerId} /><ReportButton targetType="itinerary" targetId={id} /><AdminModerate contentType="itinerary" contentId={id} after="/explore" /></div></div>
    <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
      <section className="space-y-4">{it.days.map((d) => <article key={d._id} className={`${card} p-5`}><p className="text-xs font-semibold tracking-wider text-blue-700 uppercase">Day {d.dayNumber} · {day(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}</p><h2 className="mt-1 text-xl font-bold">{d.city}</h2>{d.notes && <p className="mt-2 whitespace-pre-line text-slate-600">{d.notes}</p>}
        {d.activities.length > 0 && <ul className="mt-4 space-y-3">{d.activities.map((a) => <li key={a._id} className="rounded-xl bg-slate-50 p-4"><p className="font-semibold">{a.startTime && <span className="mr-2 text-blue-700">{a.startTime}</span>}{a.title}</p>{a.description && <p className="mt-1 text-sm text-slate-600">{a.description}</p>}{a.cost ? <p className="mt-1 text-sm text-slate-500">{money(a.cost, a.currency ?? 'EGP')}</p> : null}{a.images.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{a.images.map((img) => <img key={img._id} src={img.url} alt={img.caption ?? a.title} className="h-24 w-32 rounded-lg object-cover" />)}</div>}</li>)}</ul>}</article>)}</section>
      <aside className={`${card} h-fit p-6`}><h2 className="text-lg font-bold">Budget</h2>{Object.keys(totals).length ? <ul className="mt-3 space-y-2">{Object.entries(totals).map(([c, v]) => <li key={c} className="flex justify-between"><span className="text-slate-600">In {c}</span><strong>{money(v, c)}</strong></li>)}</ul> : <p className="mt-2 text-slate-600">No costs recorded.</p>}
        {(it.budgetEntries?.length ?? 0) > 0 && <ul className="mt-4 space-y-1 border-t border-slate-100 pt-3 text-sm">{it.budgetEntries.map((b) => <li key={b._id} className="flex justify-between gap-2"><span className="text-slate-600">{titleCase(b.category)}{b.description ? ` · ${b.description}` : ''}</span><span>{money(b.amount, b.currency)}</span></li>)}</ul>}
        <p className="mt-4 text-xs text-slate-500">Clone this itinerary to convert the budget into your currency and adjust it.</p></aside>
    </div>
  </>;
}
