'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Icon, PageTitle, SectionHead, Stat, Table, Badge, Skeleton } from '@/components/ui';
import { statusTone, card } from '@/components/styles';
import { get } from '@/lib/api';
import { day, money, titleCase } from '@/lib/format';

type B = { id: string; type: string; reference: string; user: { name: string }; provider?: { name: string }; dates: { start: string }; amount: { value: number; currency: string }; status: string };

export default function AdminOverview() {
  const [d, setD] = useState<{ users: number; bookings: B[]; bookingsTotal: number; reports: number; airlines: number; hotels: number } | null>(null);
  useEffect(() => {
    Promise.all([
      get<{ pagination: { total: number } }>('/admin/users', { page: 1 }),
      get<{ items: B[]; total: number }>('/admin/bookings', { page: 1 }),
      get<{ total: number }>('/admin/reports', { page: 1, status: 'open' }).catch(() => ({ total: 0 })),
      get<{ total: number }>('/airlines', { page: 1 }),
      get<unknown[]>('/hotels/moderator/assigned', { page: 1 }).catch(() => []),
    ]).then(([u, b, r, a, h]) => setD({ users: u.pagination.total, bookings: b.items, bookingsTotal: b.total, reports: r.total, airlines: a.total, hotels: h.length }));
  }, []);
  if (!d) return <Skeleton rows={3} />;
  return <>
    <PageTitle eyebrow="Platform administration" title="Admin overview" />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat label="Accounts" value={String(d.users)} icon="users" /><Stat label="Bookings" value={String(d.bookingsTotal)} icon="case" /><Stat label="Open reports" value={String(d.reports)} icon="flag" note={d.reports ? 'Need review' : 'All clear'} /><Stat label="Providers" value={`${d.airlines} airlines · ${d.hotels} hotels`} icon="building" /></div>
    <div className="mt-7 grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <section><SectionHead title="Latest bookings" action={<Link href="/admin/bookings" className="flex min-h-11 items-center gap-2 font-semibold text-blue-600">All bookings<Icon name="arrow" className="h-4 w-4" /></Link>} />
        <Table head={['Reference', 'Traveller', 'Provider', 'Date', 'Amount', 'Status']} empty="No bookings yet." rows={d.bookings.slice(0, 6).map((b) => [<span key="r" className="font-semibold">{b.reference}</span>, b.user.name, b.provider?.name ?? '—', day(b.dates.start), money(b.amount.value, b.amount.currency), <Badge key="s" tone={statusTone(b.status)}>{titleCase(b.status)}</Badge>])} /></section>
      <section className={`${card} p-5`}><h2 className="text-lg font-bold">Shortcuts</h2><ul className="mt-4 space-y-2">{([['users', 'Create a moderator', '/admin/accounts'], ['building', 'Add an airline or hotel', '/admin/providers'], ['flag', 'Review reports', '/admin/reports'], ['list', 'Audit log', '/admin/audit']] as const).map(([i, t, h]) => <li key={h}><Link href={h} className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 font-medium hover:bg-slate-100"><Icon name={i} className="h-4 w-4 text-blue-600" />{t}</Link></li>)}</ul></section>
    </div>
  </>;
}
