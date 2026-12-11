'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, PageTitle, Empty, Skeleton, ErrorState, Modal, Field, Badge, Pagination, Confirm } from '@/components/ui';
import { card, input, blueButton, ghostButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, post, del, ApiError } from '@/lib/api';
import { day, addDays, todayIso } from '@/lib/format';
import type { Country, Itinerary } from '@/lib/types';

export function ItineraryList({ countries }: { countries: Country[] }) {
  const router = useRouter();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Itinerary[]; totalPages: number } | null>(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: '', countries: [] as string[], startDate: addDays(todayIso(), 30) });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState<Itinerary | null>(null);
  const load = useCallback(() => { setError(''); get<{ items: Itinerary[]; totalPages: number }>('/itineraries', { page }).then(setData).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load itineraries.')); }, [page]);
  useEffect(() => { load(); }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const x: Record<string, string> = {};
    if (!form.title.trim()) x.title = 'Give your trip a title.'; else if (form.title.length > 100) x.title = 'Keep it under 100 characters.';
    if (!form.countries.length) x.countries = 'Pick at least one country.';
    if (!form.startDate) x.startDate = 'Choose a start date.';
    setErrs(x); if (Object.keys(x).length) return;
    setBusy(true);
    try { const it = await post<Itinerary>('/itineraries', { title: form.title.trim(), countries: form.countries, startDate: form.startDate }); router.push(`/itineraries/${it._id}`); }
    catch (er) { setErrs({ form: er instanceof ApiError ? er.message : 'Could not create the itinerary.' }); setBusy(false); }
  }
  async function confirmDelete() {
    if (!remove) return;
    try { await del(`/itineraries/${remove._id}`); toast('Itinerary deleted.'); setRemove(null); load(); } catch (e) { toast(e instanceof ApiError ? e.message : 'Could not delete.', 'error'); }
  }
  const name = (code: string) => countries.find((c) => c.code === code)?.name ?? code;
  return <>
    <PageTitle eyebrow="Day by day. Budget included." title="My itineraries" aside={<button className={`${blueButton} flex items-center gap-2`} onClick={() => setCreating(true)}><Icon name="plus" className="h-4 w-4" />New itinerary</button>} />
    {error ? <ErrorState message={error} onRetry={load} /> : !data ? <Skeleton rows={3} /> : !data.items.length ? <Empty icon="route" title="No itineraries yet." body="Plan a trip day by day — cities, activities and a budget in one place." action={<div className="flex justify-center gap-3"><button className={blueButton} onClick={() => setCreating(true)}>Create your first itinerary</button><Link className={`${ghostButton} flex items-center`} href="/explore">Browse public ones</Link></div>} />
      : <><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.items.map((it) => {
        const cities = [...new Set(it.days.map((d) => d.city))];
        return <article key={it._id} className={`${card} flex flex-col p-5`}>
          <div className="flex items-start justify-between gap-3"><Link href={`/itineraries/${it._id}`} className="text-lg font-bold hover:text-blue-600">{it.title}</Link><Badge tone={it.isPublic ? 'green' : 'slate'}>{it.isPublic ? 'Public' : 'Private'}</Badge></div>
          <p className="mt-2 text-sm text-slate-600">{it.countries.map(name).join(', ')}</p>
          <p className="mt-1 text-sm text-slate-600">Starts {day(it.startDate)} · {it.days.length} day{it.days.length === 1 ? '' : 's'}</p>
          {cities.length > 0 && <p className="mt-2 flex items-center gap-1 text-sm text-slate-500"><Icon name="map" className="h-3.5 w-3.5" />{cities.join(' → ')}</p>}
          <div className="mt-auto flex gap-2 pt-4"><Link href={`/itineraries/${it._id}`} className={`${blueButton} flex flex-1 items-center justify-center`}>Open</Link><button aria-label={`Delete ${it.title}`} className={`${ghostButton} text-rose-600`} onClick={() => setRemove(it)}><Icon name="trash" className="h-4 w-4" /></button></div>
        </article>; })}</div>
        <Pagination page={page} pages={Math.max(1, data.totalPages)} onPage={setPage} /></>}
    {creating && <Modal title="New itinerary" onClose={() => setCreating(false)}><form onSubmit={create} noValidate className="space-y-4">
      <Field label="Title" error={errs.title}><input className={input} maxLength={100} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="A week in Dubai" autoFocus /></Field>
      <fieldset><legend className="font-medium">Countries</legend><div className="mt-2 grid grid-cols-2 gap-2">{countries.map((c) => <label key={c.code} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3"><input type="checkbox" className="h-4 w-4 accent-blue-600" checked={form.countries.includes(c.code)} onChange={(e) => setForm({ ...form, countries: e.target.checked ? [...form.countries, c.code] : form.countries.filter((x) => x !== c.code) })} />{c.name}</label>)}</div>{errs.countries && <p className="mt-1.5 text-xs font-medium text-rose-600">{errs.countries}</p>}</fieldset>
      <Field label="Start date" error={errs.startDate}><input type="date" className={input} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></Field>
      {errs.form && <p role="alert" className="text-sm font-medium text-rose-600">{errs.form}</p>}
      <div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setCreating(false)}>Cancel</button><button disabled={busy} className={`${blueButton} flex-1`}>{busy ? 'Creating…' : 'Create itinerary'}</button></div>
    </form></Modal>}
    {remove && <Confirm title="Delete this itinerary?" body={<>“{remove.title}” and all its days, activities and budget will be permanently deleted.</>} action="Delete itinerary" onCancel={() => setRemove(null)} onConfirm={confirmDelete} />}
  </>;
}
