'use client';
import { useEffect, useState } from 'react';
import { PageTitle, Table, Skeleton, Pagination } from '@/components/ui';
import { input } from '@/components/styles';
import { get } from '@/lib/api';
import { dateTime, titleCase } from '@/lib/format';

type L = { _id: string; action: string; actorId: string; targetType: string; targetId: string; details?: Record<string, unknown>; createdAt: string; ipAddress?: string };

export default function Audit() {
  const [q, setQ] = useState({ action: '', targetType: '', from: '', to: '', page: 1 });
  const [data, setData] = useState<{ data: L[]; pagination: { totalPages: number } } | null>(null);
  useEffect(() => { setData(null); get<{ data: L[]; pagination: { totalPages: number } }>('/admin/audit-logs', { action: q.action || undefined, targetType: q.targetType || undefined, from: q.from || undefined, to: q.to || undefined, page: q.page }).then(setData).catch(() => setData({ data: [], pagination: { totalPages: 1 } })); }, [q]);
  return <>
    <PageTitle eyebrow="Every admin action, newest first" title="Audit log" />
    <form className="mb-5 flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setQ({ ...q, action: String(f.get('action') ?? '').trim().toUpperCase(), page: 1 }); }}><input name="action" aria-label="Action" placeholder="Action, e.g. USER_SUSPENDED" defaultValue={q.action} className={`${input} w-72`} /><select aria-label="Target type" value={q.targetType} onChange={(e) => setQ({ ...q, targetType: e.target.value, page: 1 })} className={`${input} w-48`}><option value="">All targets</option>{['user', 'moderator', 'airline', 'hotel', 'post', 'comment', 'review', 'itinerary', 'report'].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</select><label className="flex items-center gap-2 text-sm">From<input type="date" value={q.from} onChange={(e) => setQ({ ...q, from: e.target.value, page: 1 })} className={`${input} w-44`} /></label><label className="flex items-center gap-2 text-sm">To<input type="date" value={q.to} onChange={(e) => setQ({ ...q, to: e.target.value, page: 1 })} className={`${input} w-44`} /></label><button className="min-h-12 cursor-pointer rounded-xl border border-slate-200 bg-white px-4 font-semibold">Filter</button></form>
    {!data ? <Skeleton rows={4} /> : <><Table head={['When', 'Action', 'Target', 'Actor', 'Details']} empty="No entries match." rows={data.data.map((l) => [dateTime(l.createdAt), <span key="a" className="font-semibold">{titleCase(l.action.toLowerCase())}</span>, `${titleCase(l.targetType ?? '')} ${l.targetId ? `· …${String(l.targetId).slice(-6)}` : ''}`, <span key="u" className="text-xs text-slate-500">…{String(l.actorId).slice(-6)}</span>, <code key="d" className="text-xs text-slate-500">{l.details ? JSON.stringify(l.details).slice(0, 80) : '—'}</code>])} />
      <Pagination page={q.page} pages={Math.max(1, data.pagination.totalPages)} onPage={(p) => setQ({ ...q, page: p })} /></>}
  </>;
}
