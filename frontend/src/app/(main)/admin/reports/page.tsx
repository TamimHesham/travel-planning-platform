'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { PageTitle, Table, Badge, Skeleton, Pagination, Confirm, Chips } from '@/components/ui';
import { statusTone, ghostButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, patch, ApiError } from '@/lib/api';
import { dateTime, titleCase } from '@/lib/format';

type R = { id: string; contentType: string; contentId: string; reason: string; status: string; createdAt: string; contentOwnerId?: string };
const FILTERS = ['Open', 'Resolved', 'All'] as const;
const linkFor = (r: R) => r.contentType === 'post' ? `/blog/${r.contentId}` : r.contentType === 'itinerary' ? `/explore/${r.contentId}` : null;

export default function Reports() {
  const toast = useToast();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('Open');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: R[]; totalPages: number } | null>(null);
  const [act, setAct] = useState<{ r: R; decision: 'dismiss' | 'hide' | 'delete' } | null>(null);
  const load = useCallback(() => { setData(null); get<{ items: R[]; totalPages: number }>('/admin/reports', { page, status: filter === 'All' ? undefined : filter.toLowerCase() }).then(setData).catch(() => setData({ items: [], totalPages: 1 })); }, [page, filter]);
  useEffect(() => { load(); }, [load]);
  return <>
    <PageTitle eyebrow="Content travellers flagged" title="Reports" />
    <div className="mb-5"><Chips items={FILTERS} value={filter} onChange={(v) => { setFilter(v); setPage(1); }} /></div>
    {!data ? <Skeleton rows={3} /> : <><Table head={['Reported', 'Content', 'Reason', 'Status', '']} empty="No reports here." rows={data.items.map((r) => { const href = linkFor(r); return [dateTime(r.createdAt), href ? <Link key="c" href={href} className="font-semibold text-blue-600">{titleCase(r.contentType)}</Link> : <span key="c" className="font-semibold">{titleCase(r.contentType)} <span className="text-xs text-slate-400">{r.contentId.slice(-6)}</span></span>, <span key="r" className="text-sm">{r.reason}</span>, <Badge key="s" tone={statusTone(r.status)}>{titleCase(r.status)}</Badge>,
      r.status === 'open' ? <div key="x" className="flex justify-end gap-2"><button className={`${ghostButton} min-h-9 px-3 text-sm`} onClick={() => setAct({ r, decision: 'dismiss' })}>Dismiss</button><button className={`${ghostButton} min-h-9 px-3 text-sm text-amber-700`} onClick={() => setAct({ r, decision: 'hide' })}>Hide</button><button className={`${ghostButton} min-h-9 px-3 text-sm text-rose-600`} onClick={() => setAct({ r, decision: 'delete' })}>Delete</button></div> : <span key="x" />]; })} />
      <Pagination page={page} pages={Math.max(1, data.totalPages)} onPage={setPage} /></>}
    {act && <Confirm danger={act.decision !== 'dismiss'} title={`${titleCase(act.decision)} this ${act.r.contentType}?`} body={act.decision === 'dismiss' ? 'The report is closed and the content stays visible.' : act.decision === 'hide' ? 'The content is hidden from everyone except its owner. The owner is notified.' : 'The content is permanently deleted. The owner is notified. This can’t be undone.'} action={titleCase(act.decision)} onCancel={() => setAct(null)} onConfirm={async () => { const a = act; setAct(null); try { await patch(`/admin/reports/${a.r.id}/resolve`, { decision: a.decision }); toast('Report resolved.'); load(); } catch (x) { toast(x instanceof ApiError ? x.message : 'Could not resolve.', 'error'); } }} />}
  </>;
}
