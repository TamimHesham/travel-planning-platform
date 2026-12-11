import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Icon } from '@/components/ui';
import { card } from '@/components/styles';
import { publicGet } from '@/lib/server';
import { day } from '@/lib/format';
import { ReportButton } from '@/components/ReportButton';
import { AdminModerate } from '@/components/AdminModerate';
import { Engagement } from './Engagement';
import type { Post } from '@/lib/types';

/** ISR: a published story is the same for every reader, so it's cached and regenerated at most every 60 s.
 *  Likes and comments are loaded client-side so they stay live. */
export const revalidate = 60;
/** No pages are pre-built; each one is generated on its first visit, then cached and revalidated (on-demand ISR). */
export function generateStaticParams() { return []; }

const load = (id: string) => publicGet<Post>(`/posts/${id}`, 60);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const r = await load((await params).id);
  return r.ok ? { title: r.data.title, description: r.data.content.slice(0, 150) } : { title: 'Story' };
}

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await load(id);
  if (!r.ok || r.data.status !== 'published') notFound();
  const p = r.data;
  const author = typeof p.author === 'string' ? null : p.author;
  return <article className="mx-auto max-w-3xl">
    <Link href="/blog" className="mb-4 flex min-h-11 w-fit items-center gap-2 font-semibold text-blue-600"><Icon name="arrow" className="h-4 w-4 rotate-180" />All stories</Link>
    <div className="flex flex-wrap gap-1.5">{p.tags.map((t) => <Link key={t} href={`/blog?tag=${encodeURIComponent(t)}`} className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">#{t}</Link>)}</div>
    <h1 className="mt-3 text-4xl font-bold tracking-[-1.2px]">{p.title}</h1>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-slate-600">by {author ? <Link className="font-semibold text-blue-600" href={`/authors/${author._id}`}>{author.firstName} {author.lastName}</Link> : 'a traveller'} · {day(p.publishedAt ?? p.createdAt)}{new Date(p.updatedAt).getTime() - new Date(p.publishedAt ?? p.createdAt).getTime() > 120000 ? ` · edited ${day(p.updatedAt)}` : ''}</p><div className="flex gap-2"><ReportButton targetType="post" targetId={p._id} /><AdminModerate contentType="post" contentId={p._id} after="/blog" /></div></div>
    {p.images.length > 0 && <div className={`mt-6 grid gap-3 ${p.images.length > 1 ? 'md:grid-cols-2' : ''}`}>{p.images.map((img, i) => <img key={img._id} src={img.url} alt={`${p.title} — photo ${i + 1}`} className={`w-full rounded-2xl object-cover ${i === 0 ? 'max-h-[420px] md:col-span-2' : 'h-56'}`} />)}</div>}
    <div className={`${card} mt-6 p-7 text-lg leading-relaxed whitespace-pre-line text-slate-700`}>{p.content}</div>
    <Engagement postId={p._id} authorId={author?._id ?? ''} initialLikes={p.likesCount} />
  </article>;
}
