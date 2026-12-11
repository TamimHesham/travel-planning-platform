import Link from 'next/link';
import type { Metadata } from 'next';
import { Icon, PageTitle, Empty } from '@/components/ui';
import { card, input, blueButton } from '@/components/styles';
import { serverGet, publicGet, sessionRole } from '@/lib/server';
import { day } from '@/lib/format';
import type { Post } from '@/lib/types';

export const metadata: Metadata = { title: 'Stories' };
export const dynamic = 'force-dynamic'; // search, tag and sort come from the query string

// Search results come back slimmer ({ excerpt, interactionScore }) than the default listing ({ content, likesCount, … }).
type Listed = Partial<Post> & Pick<Post, '_id' | 'title' | 'tags' | 'author'> & { excerpt?: string; interactionScore?: number };
const excerpt = (p: Listed) => { const s = p.excerpt ?? p.content ?? ''; return s.length > 180 ? `${s.slice(0, 180).trimEnd()}…` : s; };
const authorName = (p: Listed) => (typeof p.author === 'string' ? 'Traveller' : `${p.author.firstName} ${p.author.lastName}`);

export default async function Blog({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const sort = ['newest', 'most_liked', 'most_commented', 'oldest'].includes(sp.sort ?? '') ? sp.sort! : 'newest';
  const [res, tags, role] = await Promise.all([
    serverGet<{ data: Listed[]; meta: { total: number; totalPages: number } }>('/posts', { q: sp.q || undefined, tag: sp.tag || undefined, sort, page }),
    publicGet<{ data: { name: string; postsCount: number }[] }>('/tags', 300, { page: 1 }),
    sessionRole(),
  ]);
  const href = (p: Record<string, string | undefined>) => `/blog?${new URLSearchParams(Object.entries({ q: sp.q, tag: sp.tag, sort, ...p }).filter(([, v]) => v) as [string, string][])}`;
  return <>
    <PageTitle eyebrow="Stories from the road." title="Travel stories" aside={role === 'traveler' ? <Link href="/blog/write" className={`${blueButton} flex items-center gap-2`}><Icon name="pen" className="h-4 w-4" />Write a story</Link> : undefined} />
    <form className={`${card} mb-4 grid gap-3 p-4 md:grid-cols-[1fr_220px_auto]`} role="search"><input name="q" defaultValue={sp.q} placeholder="Search titles, tags or authors" aria-label="Search stories" className={input} />{sp.tag && <input type="hidden" name="tag" value={sp.tag} />}
      <select name="sort" defaultValue={sort} aria-label="Sort stories" className={input}><option value="newest">Newest</option><option value="most_liked">Most liked</option><option value="most_commented">Most commented</option><option value="oldest">Oldest</option></select>
      <button className={`${blueButton} flex items-center justify-center gap-2`}><Icon name="search" className="h-4 w-4" />Search</button></form>
    {tags.ok && tags.data.data.length > 0 && <div className="mb-6 flex flex-wrap gap-2">{sp.tag && <Link href={href({ tag: undefined, page: undefined })} className="rounded-full bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white">#{sp.tag} ✕</Link>}{tags.data.data.filter((t) => t.name !== sp.tag).slice(0, 15).map((t) => <Link key={t.name} href={href({ tag: t.name, page: undefined })} className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700">#{t.name} <span className="text-slate-400">{t.postsCount}</span></Link>)}</div>}
    {!res.ok ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-800">{res.message}</p>
      : !res.data.data.length ? <Empty icon="pen" title="No stories found." body={sp.q || sp.tag ? 'Try another search or tag.' : 'Be the first to share a trip.'} />
      : <><div className="grid gap-4 md:grid-cols-2">{res.data.data.map((p) => <article key={p._id} className={`${card} flex flex-col overflow-hidden`}>
        {p.images?.[0] && <img src={p.images[0].url} alt="" className="h-44 w-full object-cover" />}
        <div className="flex flex-1 flex-col p-5"><Link href={`/blog/${p._id}`} className="text-lg font-bold hover:text-blue-600">{p.title}</Link><p className="mt-1 text-sm text-slate-500">by {typeof p.author === 'string' ? authorName(p) : <Link className="font-semibold text-slate-700 hover:text-blue-600" href={`/authors/${p.author._id}`}>{authorName(p)}</Link>} · {day(p.publishedAt ?? p.createdAt ?? null)}</p>
          <p className="mt-3 flex-1 text-slate-600">{excerpt(p)}</p>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap gap-1.5">{p.tags.map((t) => <Link key={t} href={href({ tag: t, page: undefined })} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">#{t}</Link>)}</div>{p.likesCount !== undefined ? <span className="flex items-center gap-3 text-sm text-slate-500"><span className="flex items-center gap-1"><Icon name="heart" className="h-4 w-4" />{p.likesCount}</span><span className="flex items-center gap-1"><Icon name="message" className="h-4 w-4" />{p.commentsCount}</span></span> : <span className="text-sm text-slate-500">{p.interactionScore ?? 0} likes + comments</span>}</div></div>
      </article>)}</div>
        {res.data.meta.totalPages > 1 && <nav className="mt-5 flex items-center justify-between text-sm" aria-label="Pagination"><span>Page {page} of {res.data.meta.totalPages}</span><div className="flex gap-2">{page > 1 && <Link className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold" href={href({ page: String(page - 1) })}>Previous</Link>}{page < res.data.meta.totalPages && <Link className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold" href={href({ page: String(page + 1) })}>Next</Link>}</div></nav>}</>}
  </>;
}
