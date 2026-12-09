'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, Modal, Field, Skeleton, ErrorState, Toggle, Confirm, Empty } from '@/components/ui';
import { card, input, blueButton, ghostButton, softButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, post, patch, del, upload, checkImage, ApiError } from '@/lib/api';
import { day, money } from '@/lib/format';
import { BudgetPanel } from './BudgetPanel';
import type { Activity, Airport, City, Country, Day, Itinerary } from '@/lib/types';

type ActForm = { title: string; description: string; startTime: string; cost: string; currency: string };
const emptyAct: ActForm = { title: '', description: '', startTime: '', cost: '', currency: 'EGP' };

export function Editor({ id, cities, countries, airports }: { id: string; cities: City[]; countries: Country[]; airports: Airport[] }) {
  const toast = useToast();
  const router = useRouter();
  const [it, setIt] = useState<Itinerary | null>(null);
  const [error, setError] = useState('');
  const [currencies, setCurrencies] = useState<string[]>(['EGP']);
  const [dayForm, setDayForm] = useState<{ dayId?: string; city: string; notes: string } | null>(null);
  const [act, setAct] = useState<{ day: Day; activity?: Activity; f: ActForm } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; action: string; run: () => Promise<unknown> } | null>(null);
  const [meta, setMeta] = useState<{ title: string; startDate: string } | null>(null);
  const [formErr, setFormErr] = useState('');
  const [version, setVersion] = useState(0);
  const load = useCallback(async () => { try { setIt(await get<Itinerary>(`/itineraries/${id}`)); setVersion((v) => v + 1); } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not load the itinerary.'); } }, [id]);
  useEffect(() => { load(); get<{ items: string[] }>('/reference-data/currencies').then((c) => setCurrencies(c.items)).catch(() => {}); }, [load]);
  async function run(fn: () => Promise<unknown>, ok?: string) { try { await fn(); if (ok) toast(ok); await load(); return true; } catch (e) { toast(e instanceof ApiError ? e.message : 'Something went wrong.', 'error'); return false; } }

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!it) return <Skeleton rows={4} />;
  const allowed = cities.filter((c) => it.countries.includes(c.country_code));
  const cityId = (name: string) => cities.find((c) => c.name === name || c.city_id === name)?.city_id ?? name;

  async function saveDay(e: React.FormEvent) {
    e.preventDefault(); if (!dayForm) return;
    if (!dayForm.city) return setFormErr('Choose a city.');
    const ok = await run(() => dayForm.dayId ? patch(`/itineraries/${id}/days/${dayForm.dayId}`, { city: dayForm.city, notes: dayForm.notes }) : post(`/itineraries/${id}/days`, { city: dayForm.city, notes: dayForm.notes || undefined }), dayForm.dayId ? 'Day updated.' : 'Day added.');
    if (ok) setDayForm(null);
  }
  async function move(index: number, dir: -1 | 1) {
    const ids = it!.days.map((d) => d._id); const j = index + dir; [ids[index], ids[j]] = [ids[j], ids[index]];
    await run(() => patch(`/itineraries/${id}/days/reorder`, { dayIds: ids }));
  }
  async function saveAct(e: React.FormEvent) {
    e.preventDefault(); if (!act) return;
    const f = act.f; setFormErr('');
    if (!f.title.trim()) return setFormErr('Give the activity a name.');
    if (f.cost && (Number(f.cost) < 0 || Number.isNaN(Number(f.cost)))) return setFormErr('Cost must be zero or more.');
    const body = { title: f.title.trim(), description: f.description.trim() || undefined, startTime: f.startTime || undefined, cost: f.cost === '' ? undefined : Number(f.cost), currency: f.cost === '' ? undefined : f.currency };
    const ok = await run(() => act.activity ? patch(`/itineraries/${id}/days/${act.day._id}/activities/${act.activity._id}`, body) : post(`/itineraries/${id}/days/${act.day._id}/activities`, body), act.activity ? 'Activity updated.' : 'Activity added.');
    if (ok) setAct(null);
  }
  async function addImages(d: Day, a: Activity, files: FileList | null) {
    if (!files?.length) return;
    if (a.images.length + files.length > 5) return toast('An activity can have at most 5 photos.', 'error');
    for (const file of Array.from(files)) {
      const bad = checkImage(file); if (bad) { toast(bad, 'error'); continue; }
      const fd = new FormData(); fd.append('file', file);
      await run(() => upload(`/itineraries/${id}/days/${d._id}/activities/${a._id}/images`, fd));
    }
    toast('Photos uploaded.');
  }
  async function saveMeta(e: React.FormEvent) {
    e.preventDefault(); if (!meta) return;
    if (!meta.title.trim() || meta.title.length > 100) return setFormErr('Title must be 1–100 characters.');
    if (await run(() => patch(`/itineraries/${id}`, { title: meta.title.trim(), startDate: meta.startDate }), 'Itinerary updated.')) setMeta(null);
  }

  return <>
    <Link href="/itineraries" className="mb-4 flex min-h-11 w-fit items-center gap-2 font-semibold text-blue-600"><Icon name="arrow" className="h-4 w-4 rotate-180" />My itineraries</Link>
    <div className="mb-7 flex flex-wrap items-start justify-between gap-4">
      <div><p className="mb-1.5 text-sm text-slate-600">{it.countries.map((c) => countries.find((x) => x.code === c)?.name ?? c).join(', ')} · starts {day(it.startDate)} · {it.days.length} day{it.days.length === 1 ? '' : 's'}</p>
        <h1 className="flex flex-wrap items-center gap-3 text-3xl font-bold tracking-[-1px]">{it.title}<button aria-label="Edit title and start date" onClick={() => { setFormErr(''); setMeta({ title: it.title, startDate: it.startDate.slice(0, 10) }); }} className="cursor-pointer rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-blue-600"><Icon name="pen" className="h-4 w-4" /></button></h1></div>
      <div className="flex flex-wrap items-center gap-4"><Toggle checked={it.isPublic} label={it.isPublic ? 'Public' : 'Private'} onChange={(v) => run(() => patch(`/itineraries/${id}`, { isPublic: v }), v ? 'Now public — anyone can find and clone it.' : 'Now private.')} />
        {it.isPublic && <Link href={`/explore/${id}`} className={`${ghostButton} flex items-center gap-2`}><Icon name="eye" className="h-4 w-4" />Public view</Link>}
        <button className={`${ghostButton} text-rose-600`} onClick={() => setConfirm({ title: 'Delete this itinerary?', body: `“${it.title}” and everything in it will be permanently deleted.`, action: 'Delete itinerary', run: async () => { await del(`/itineraries/${id}`); router.push('/itineraries'); } })}><Icon name="trash" className="h-4 w-4" /></button></div>
    </div>
    <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
      <section className="space-y-4" aria-label="Days">
        {!it.days.length && <Empty icon="calendar" title="No days yet." body="Add your first day and choose the city you’ll be in." />}
        {it.days.map((d, i) => <article key={d._id} className={`${card} p-5`}>
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold tracking-wider text-blue-700 uppercase">Day {d.dayNumber} · {day(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}</p><h2 className="mt-1 flex items-center gap-2 text-xl font-bold"><Icon name="map" className="h-4 w-4 text-slate-400" />{d.city}</h2>{d.notes && <p className="mt-2 whitespace-pre-line text-slate-600">{d.notes}</p>}</div>
            <div className="flex gap-1"><button aria-label={`Move day ${d.dayNumber} up`} disabled={i === 0} onClick={() => move(i, -1)} className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><Icon name="up" className="h-4 w-4" /></button><button aria-label={`Move day ${d.dayNumber} down`} disabled={i === it.days.length - 1} onClick={() => move(i, 1)} className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><Icon name="down" className="h-4 w-4" /></button><button aria-label={`Edit day ${d.dayNumber}`} onClick={() => { setFormErr(''); setDayForm({ dayId: d._id, city: cityId(d.cityId ?? d.city), notes: d.notes ?? '' }); }} className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100"><Icon name="pen" className="h-4 w-4" /></button><button aria-label={`Delete day ${d.dayNumber}`} onClick={() => setConfirm({ title: `Delete day ${d.dayNumber}?`, body: 'Its activities and budget entries are removed too. Later days move up and their dates are recalculated.', action: 'Delete day', run: () => del(`/itineraries/${id}/days/${d._id}`) })} className="cursor-pointer rounded-lg p-2 text-rose-500 hover:bg-rose-50"><Icon name="trash" className="h-4 w-4" /></button></div></div>
          <ul className="mt-4 space-y-3">{d.activities.map((a) => <li key={a._id} className="rounded-xl bg-slate-50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold">{a.startTime && <span className="mr-2 text-blue-700">{a.startTime}</span>}{a.title}</p>{a.description && <p className="mt-1 text-sm text-slate-600">{a.description}</p>}{a.cost !== undefined && a.cost !== null && <p className="mt-1 text-sm text-slate-500">{money(a.cost, a.currency ?? 'EGP')}</p>}</div>
              <div className="flex gap-1"><label className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-white" aria-label={`Add photos to ${a.title}`}><Icon name="image" className="h-4 w-4" /><input type="file" accept="image/jpeg,image/png" multiple className="sr-only" onChange={(e) => { addImages(d, a, e.target.files); e.target.value = ''; }} /></label><button aria-label={`Edit ${a.title}`} onClick={() => { setFormErr(''); setAct({ day: d, activity: a, f: { title: a.title, description: a.description ?? '', startTime: a.startTime ?? '', cost: a.cost === undefined || a.cost === null ? '' : String(a.cost), currency: a.currency ?? 'EGP' } }); }} className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-white"><Icon name="pen" className="h-4 w-4" /></button><button aria-label={`Delete ${a.title}`} onClick={() => setConfirm({ title: 'Delete this activity?', body: `“${a.title}” and its photos will be removed.`, action: 'Delete activity', run: () => del(`/itineraries/${id}/days/${d._id}/activities/${a._id}`) })} className="cursor-pointer rounded-lg p-2 text-rose-500 hover:bg-rose-50"><Icon name="trash" className="h-4 w-4" /></button></div></div>
            {a.images.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{a.images.map((img) => <div key={img._id} className="group relative"><img src={img.url} alt={img.caption ?? a.title} className="h-20 w-28 rounded-lg object-cover" /><button aria-label="Remove photo" onClick={() => setConfirm({ title: 'Remove this photo?', body: 'The photo will be deleted from the activity.', action: 'Remove photo', run: () => del(`/itineraries/${id}/days/${d._id}/activities/${a._id}/images/${img._id}`) })} className="absolute top-1 right-1 cursor-pointer rounded-full bg-white/90 p-1 text-rose-600 shadow"><Icon name="close" className="h-3.5 w-3.5" /></button></div>)}</div>}
          </li>)}</ul>
          <button className={`${softButton} mt-4 flex items-center gap-2`} onClick={() => { setFormErr(''); setAct({ day: d, f: emptyAct }); }}><Icon name="plus" className="h-4 w-4" />Add activity</button>
        </article>)}
        <button disabled={it.days.length >= 60} onClick={() => { setFormErr(''); setDayForm({ city: allowed[0]?.city_id ?? '', notes: '' }); }} className={`${blueButton} flex w-full items-center justify-center gap-2 disabled:opacity-50`}><Icon name="plus" className="h-4 w-4" />{it.days.length >= 60 ? 'Maximum of 60 days reached' : `Add day ${it.days.length + 1}`}</button>
      </section>
      <BudgetPanel version={version} it={it} currencies={currencies} airports={airports} reload={load} />
    </div>
    {meta && <Modal title="Edit itinerary" onClose={() => setMeta(null)}><form onSubmit={saveMeta} className="space-y-4"><Field label="Title"><input className={input} maxLength={100} value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></Field><Field label="Start date" hint="Day dates are recalculated from the start date."><input type="date" className={input} value={meta.startDate} onChange={(e) => setMeta({ ...meta, startDate: e.target.value })} /></Field>{formErr && <p role="alert" className="text-sm text-rose-600">{formErr}</p>}<div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setMeta(null)}>Cancel</button><button className={`${blueButton} flex-1`}>Save</button></div></form></Modal>}
    {dayForm && <Modal title={dayForm.dayId ? 'Edit day' : `Add day ${it.days.length + 1}`} onClose={() => setDayForm(null)}><form onSubmit={saveDay} className="space-y-4">
      <Field label="City" hint={`Cities in ${it.countries.map((c) => countries.find((x) => x.code === c)?.name ?? c).join(', ')}`}><select className={input} value={dayForm.city} onChange={(e) => setDayForm({ ...dayForm, city: e.target.value })}>{allowed.map((c) => <option key={c.city_id} value={c.city_id}>{c.name}</option>)}</select></Field>
      <Field label="Notes" hint="Optional"><textarea rows={4} maxLength={2000} className={`${input} py-3`} value={dayForm.notes} onChange={(e) => setDayForm({ ...dayForm, notes: e.target.value })} /></Field>
      {formErr && <p role="alert" className="text-sm text-rose-600">{formErr}</p>}
      <div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setDayForm(null)}>Cancel</button><button className={`${blueButton} flex-1`}>{dayForm.dayId ? 'Save day' : 'Add day'}</button></div></form></Modal>}
    {act && <Modal title={act.activity ? 'Edit activity' : `Add an activity · Day ${act.day.dayNumber}`} onClose={() => setAct(null)}><form onSubmit={saveAct} className="space-y-4">
      <Field label="Name"><input className={input} maxLength={120} value={act.f.title} onChange={(e) => setAct({ ...act, f: { ...act.f, title: e.target.value } })} /></Field>
      <Field label="Description" hint="Optional"><textarea rows={3} maxLength={1000} className={`${input} py-3`} value={act.f.description} onChange={(e) => setAct({ ...act, f: { ...act.f, description: e.target.value } })} /></Field>
      <div className="grid grid-cols-3 gap-3"><Field label="Time" hint="Optional"><input type="time" className={input} value={act.f.startTime} onChange={(e) => setAct({ ...act, f: { ...act.f, startTime: e.target.value } })} /></Field><Field label="Cost" hint="Optional"><input type="number" min={0} step="0.01" className={input} value={act.f.cost} onChange={(e) => setAct({ ...act, f: { ...act.f, cost: e.target.value } })} /></Field><Field label="Currency"><select className={input} value={act.f.currency} onChange={(e) => setAct({ ...act, f: { ...act.f, currency: e.target.value } })}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></Field></div>
      {formErr && <p role="alert" className="text-sm text-rose-600">{formErr}</p>}
      <div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setAct(null)}>Cancel</button><button className={`${blueButton} flex-1`}>{act.activity ? 'Save activity' : 'Add activity'}</button></div></form></Modal>}
    {confirm && <Confirm title={confirm.title} body={confirm.body} action={confirm.action} onCancel={() => setConfirm(null)} onConfirm={async () => { const c = confirm; setConfirm(null); await run(c.run, 'Deleted.'); }} />}
  </>;
}
