'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icon, PageTitle, Empty, Skeleton, ErrorState, Pagination } from '@/components/ui';
import { card, ghostButton } from '@/components/styles';
import { get, patch, ApiError } from '@/lib/api';
import { dateTime } from '@/lib/format';

type N = { _id: string; type: string; title: string; message: string; isRead: boolean; metadata?: { bookingId?: string; bookingType?: string; postId?: string }; createdAt: string };

const linkFor = (n: N) => n.metadata?.postId ? `/blog/${n.metadata.postId}` : n.metadata?.bookingId ? `/trips/${n.type.startsWith('HOTEL') || n.metadata.bookingType === 'hotel' ? 'hotel' : 'flight'}/${n.metadata.bookingId}` : null;

export function NotificationList() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ data: N[]; total: number; pageSize: number } | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { setError(''); get<{ data: N[]; total: number; pageSize: number }>('/notifications', { page }).then(setData).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load notifications.')); }, [page]);
  useEffect(() => { load(); }, [load]);
  async function read(n: N) { if (!n.isRead) { await patch(`/notifications/${n._id}/read`).catch(() => {}); window.dispatchEvent(new Event('notifications-changed')); load(); } }
  async function readAll() { await patch('/notifications/read-all').catch(() => {}); window.dispatchEvent(new Event('notifications-changed')); load(); }
  return <>
    <PageTitle eyebrow="Booking updates, refunds and community activity." title="Notifications" aside={<button className={`${ghostButton} flex items-center gap-2`} onClick={readAll}><Icon name="check" className="h-4 w-4" />Mark all as read</button>} />
    {error ? <ErrorState message={error} onRetry={load} /> : !data ? <Skeleton rows={4} /> : !data.data.length ? <Empty icon="bell" title="You’re all caught up." body="We’ll let you know about bookings, refunds and replies to your stories here." />
      : <><ul className={`${card} divide-y divide-slate-100`}>{data.data.map((n) => { const href = linkFor(n); const body = <><span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.isRead ? 'bg-transparent' : 'bg-blue-600'}`} aria-hidden /><div className="min-w-0 flex-1"><p className={`${n.isRead ? 'font-medium' : 'font-bold'}`}>{n.title}{!n.isRead && <span className="sr-only"> (unread)</span>}</p><p className="mt-0.5 text-slate-600">{n.message}</p><p className="mt-1 text-xs text-slate-500">{dateTime(n.createdAt)}</p></div></>;
        return <li key={n._id}>{href ? <Link href={href} onClick={() => read(n)} className="flex gap-3 p-5 hover:bg-slate-50">{body}</Link> : <button onClick={() => read(n)} className="flex w-full cursor-pointer gap-3 p-5 text-left hover:bg-slate-50">{body}</button>}</li>; })}</ul>
        <Pagination page={page} pages={Math.max(1, Math.ceil(data.total / (data.pageSize || 10)))} onPage={setPage} /></>}
  </>;
}
