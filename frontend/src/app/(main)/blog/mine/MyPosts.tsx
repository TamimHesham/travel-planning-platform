'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icon, PageTitle, Empty, Skeleton, ErrorState, Badge, Confirm, Pagination, Chips } from '@/components/ui';
import { card, blueButton, ghostButton, statusTone } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, del, ApiError } from '@/lib/api';
import { day, titleCase } from '@/lib/format';
import type { Post } from '@/lib/types';

const FILTERS = ['All', 'Published', 'Drafts'] as const;

export function MyPosts() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const [data, setData] = useState<{ data: Post[]; meta: { totalPages: number } } | null>(null);
  const [error, setError] = useState('');
  const [remove, setRemove] = useState<Post | null>(null);
  const load = useCallback(() => { setError(''); get<{ data: Post[]; meta: { totalPages: number } }>('/posts/mine', { page, status: filter === 'All' ? undefined : filter === 'Drafts' ? 'draft' : 'published' }).then(setData).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load your stories.')); }, [page, filter]);
  useEffect(() => { load(); }, [load]);
  return <>
    <PageTitle eyebrow="Drafts and published stories." title="My stories" aside={<Link href="/blog/write" className={`${blueButton} flex items-center gap-2`}><Icon name="pen" className="h-4 w-4" />Write a story</Link>} />
    <div className="mb-5"><Chips items={FILTERS} value={filter} onChange={(v) => { setFilter(v); setPage(1); }} /></div>
    {error ? <ErrorState message={error} onRetry={load} /> : !data ? <Skeleton rows={3} /> : !data.data.length ? <Empty icon="pen" title="No stories here." body="Write about a trip — save it as a draft and publish when you’re ready." action={<Link href="/blog/write" className={`${blueButton} inline-flex items-center`}>Write a story</Link>} />
      : <><ul className="space-y-3">{data.data.map((p) => <li key={p._id} className={`${card} flex flex-wrap items-center justify-between gap-4 p-5`}><div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold">{p.title}</h2><Badge tone={statusTone(p.isHidden ? 'hidden' : p.status)}>{p.isHidden ? 'Hidden by admin' : titleCase(p.status)}</Badge></div><p className="mt-1 text-sm text-slate-500">{p.status === 'published' ? `Published ${day(p.publishedAt)}` : `Last edited ${day(p.updatedAt)}`} · {p.likesCount} likes · {p.commentsCount} comments</p></div>
        <div className="flex gap-2">{p.status === 'published' && !p.isHidden && <Link href={`/blog/${p._id}`} className={`${ghostButton} flex items-center`}>View</Link>}<Link href={`/blog/${p._id}/edit`} className={`${ghostButton} flex items-center gap-2`}><Icon name="pen" className="h-4 w-4" />Edit</Link><button aria-label={`Delete ${p.title}`} className={`${ghostButton} text-rose-600`} onClick={() => setRemove(p)}><Icon name="trash" className="h-4 w-4" /></button></div></li>)}</ul>
        <Pagination page={page} pages={Math.max(1, data.meta.totalPages)} onPage={setPage} /></>}
    {remove && <Confirm title="Delete this story?" body={<>“{remove.title}”, its photos, likes and comments will be permanently deleted.</>} action="Delete story" onCancel={() => setRemove(null)} onConfirm={async () => { const p = remove; setRemove(null); try { await del(`/posts/${p._id}`); toast('Story deleted.'); load(); } catch (e) { toast(e instanceof ApiError ? e.message : 'Could not delete.', 'error'); } }} />}
  </>;
}
