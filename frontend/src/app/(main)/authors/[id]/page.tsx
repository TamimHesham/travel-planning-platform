import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Icon } from '@/components/ui';
import { card } from '@/components/styles';
import { publicGet } from '@/lib/server';
import { day, initials } from '@/lib/format';
import type { Itinerary, Post } from '@/lib/types';

/** ISR: author pages are public and change only when the author publishes. */
export const revalidate = 120;
/** No pages are pre-built; each one is generated on its first visit, then cached and revalidated (on-demand ISR). */
export function generateStaticParams() { return []; }

type AuthorPage = { author: { _id: string; firstName: string; lastName: string; joinedAt: string }; posts: { data: Post[]; meta: { total: number } }; itineraries: { items: Itinerary[]; total: number } };
const load = (id: string) => publicGet<AuthorPage>(`/authors/${id}`, 120);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const r = await load((await params).id);
  return { title: r.ok ? `${r.data.author.firstName} ${r.data.author.lastName}` : 'Author' };
}

export default async function Author({ params }: { params: Promise<{ id: string }> }) {
  const r = await load((await params).id);
  if (!r.ok) notFound();
  const { author, posts, itineraries } = r.data;
  const name = `${author.firstName} ${author.lastName}`;
  return <>
    <div className={`${card} mb-7 flex flex-wrap items-center gap-5 p-7`}><span className="flex h-18 w-18 items-center justify-center rounded-full bg-blue-100 text-2xl font-bold text-blue-700">{initials(name)}</span><div><h1 className="text-3xl font-bold tracking-[-1px]">{name}</h1><p className="mt-1 text-slate-600">Joined {day(author.joinedAt, { month: 'long', year: 'numeric' })} · {posts.meta.total} stor{posts.meta.total === 1 ? 'y' : 'ies'} · {itineraries.total} public itinerar{itineraries.total === 1 ? 'y' : 'ies'}</p></div></div>
    <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
      <section><h2 className="mb-4 text-xl font-bold">Stories</h2>{posts.data.length ? <ul className="space-y-3">{posts.data.map((p) => <li key={p._id}><Link href={`/blog/${p._id}`} className={`${card} block p-5 hover:shadow-md`}><p className="text-lg font-bold">{p.title}</p><p className="mt-1 text-sm text-slate-500">{day(p.publishedAt)} · <Icon name="heart" className="inline h-3.5 w-3.5" /> {p.likesCount} · <Icon name="message" className="inline h-3.5 w-3.5" /> {p.commentsCount}</p></Link></li>)}</ul> : <p className="text-slate-600">No published stories yet.</p>}</section>
      <aside><h2 className="mb-4 text-xl font-bold">Public itineraries</h2>{itineraries.items.length ? <ul className="space-y-3">{itineraries.items.map((it) => <li key={it._id}><Link href={`/explore/${it._id}`} className={`${card} block p-5 hover:shadow-md`}><p className="font-bold">{it.title}</p><p className="mt-1 text-sm text-slate-500">{it.days ? `${it.days.length} days · ` : ""}from {day(it.startDate)}</p></Link></li>)}</ul> : <p className="text-slate-600">None yet.</p>}</aside>
    </div>
  </>;
}
