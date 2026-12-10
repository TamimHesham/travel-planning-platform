'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon, PageTitle, Table, Badge, Skeleton, Modal, Field, Confirm, Pagination } from '@/components/ui';
import { statusTone, input, blueButton, ghostButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, post, patch, ApiError } from '@/lib/api';
import { day, titleCase } from '@/lib/format';
import { Rules, pwRules } from '../../../(auth)/AuthLayout';

type U = { id: string; firstName: string; lastName: string; email: string; role: string; status: string; assignedProviderId: string | null; createdAt: string };
type P = { _id: string; name: string };

export default function Accounts() {
  const toast = useToast();
  const [q, setQ] = useState({ search: '', role: '', status: '', page: 1 });
  const [data, setData] = useState<{ data: U[]; pagination: { totalPages: number } } | null>(null);
  const [providers, setProviders] = useState<{ airline: P[]; hotel: P[] }>({ airline: [], hotel: [] });
  const [act, setAct] = useState<{ u: U; kind: 'suspend' | 'reactivate' } | null>(null);
  const [reset, setReset] = useState<{ u: U; pw: string; err: string } | null>(null);
  const [create, setCreate] = useState<{ firstName: string; lastName: string; email: string; role: string; assignedProviderId: string; temporaryPassword: string; err: string } | null>(null);
  const load = useCallback(() => { setData(null); get<{ data: U[]; pagination: { totalPages: number } }>('/admin/users', { search: q.search || undefined, role: q.role || undefined, status: q.status || undefined, page: q.page }).then(setData).catch(() => setData({ data: [], pagination: { totalPages: 1 } })); }, [q]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { Promise.all([get<{ items: P[] }>('/airlines', { page: 1 }), get<P[]>('/hotels/moderator/assigned', { page: 1 })]).then(([a, h]) => setProviders({ airline: a.items, hotel: h })).catch(() => {}); }, []);
  const provName = (u: U) => [...providers.airline, ...providers.hotel].find((p) => p._id === u.assignedProviderId)?.name;
  async function doCreate(e: React.FormEvent) {
    e.preventDefault(); if (!create) return;
    if (!create.firstName.trim() || !create.lastName.trim() || !/^\S+@\S+\.\S+$/.test(create.email)) return setCreate({ ...create, err: 'Enter a name and a valid email.' });
    if (!create.assignedProviderId) return setCreate({ ...create, err: 'Choose the provider this moderator manages.' });
    if (!pwRules(create.temporaryPassword).every(([, ok]) => ok)) return setCreate({ ...create, err: 'The temporary password doesn’t meet the rules.' });
    try { const { err: _e, ...body } = create; void _e; await post('/admin/moderators', { ...body, email: body.email.trim().toLowerCase() }); toast('Moderator created. They must change the temporary password on first sign-in.'); setCreate(null); load(); }
    catch (x) { setCreate({ ...create, err: x instanceof ApiError ? x.message : 'Could not create the moderator.' }); }
  }
  async function doReset(e: React.FormEvent) {
    e.preventDefault(); if (!reset) return;
    if (!pwRules(reset.pw).every(([, ok]) => ok)) return setReset({ ...reset, err: 'The temporary password doesn’t meet the rules.' });
    try { await post(`/admin/users/${reset.u.id}/reset-password`, { password: reset.pw }); toast(`Temporary password set for ${reset.u.email}. Share it with them securely.`); setReset(null); }
    catch (x) { setReset({ ...reset, err: x instanceof ApiError ? x.message : 'Could not reset.' }); }
  }
  return <>
    <PageTitle eyebrow="Travellers, moderators and admins" title="Accounts" aside={<button className={`${blueButton} flex items-center gap-2`} onClick={() => setCreate({ firstName: '', lastName: '', email: '', role: 'airline_moderator', assignedProviderId: '', temporaryPassword: '', err: '' })}><Icon name="plus" className="h-4 w-4" />New moderator</button>} />
    <form className="mb-5 flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setQ({ ...q, search: String(f.get('search') ?? ''), page: 1 }); }}><div className="flex min-h-12 flex-1 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4"><Icon name="search" className="h-4 w-4 text-slate-500" /><input name="search" aria-label="Search accounts" placeholder="Search by name or email" defaultValue={q.search} className="flex-1 bg-transparent outline-none" /></div>
      <select aria-label="Role" value={q.role} onChange={(e) => setQ({ ...q, role: e.target.value, page: 1 })} className={`${input} w-52`}><option value="">All roles</option>{['traveler', 'airline_moderator', 'hotel_moderator', 'admin'].map((r) => <option key={r} value={r}>{titleCase(r)}</option>)}</select>
      <select aria-label="Status" value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value, page: 1 })} className={`${input} w-44`}><option value="">All statuses</option>{['active', 'suspended', 'deactivated', 'locked'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</select><button className={ghostButton}>Search</button></form>
    {!data ? <Skeleton rows={4} /> : <><Table head={['Name', 'Email', 'Role', 'Provider', 'Joined', 'Status', '']} empty="No accounts match." rows={data.data.map((u) => [<span key="n" className="font-semibold">{u.firstName} {u.lastName}</span>, u.email, titleCase(u.role), provName(u) ?? '—', day(u.createdAt), <Badge key="s" tone={statusTone(u.status)}>{titleCase(u.status)}</Badge>,
      u.role === 'admin' ? <span key="x" /> : <div key="x" className="flex justify-end gap-2">{u.status === 'suspended' ? <button className={`${ghostButton} min-h-9 px-3 text-sm`} onClick={() => setAct({ u, kind: 'reactivate' })}>Reactivate</button> : u.status === 'active' ? <button className={`${ghostButton} min-h-9 px-3 text-sm text-rose-600`} onClick={() => setAct({ u, kind: 'suspend' })}>Suspend</button> : null}<button className={`${ghostButton} min-h-9 px-3 text-sm`} onClick={() => setReset({ u, pw: '', err: '' })}>Reset password</button></div>])} />
      <Pagination page={q.page} pages={Math.max(1, data.pagination.totalPages)} onPage={(p) => setQ({ ...q, page: p })} /></>}
    {act && <Confirm danger={act.kind === 'suspend'} title={`${act.kind === 'suspend' ? 'Suspend' : 'Reactivate'} ${act.u.firstName} ${act.u.lastName}?`} body={act.kind === 'suspend' ? 'They’ll be signed out and blocked from signing in until reactivated. This is recorded in the audit log.' : 'They’ll be able to sign in again. This is recorded in the audit log.'} action={act.kind === 'suspend' ? 'Suspend account' : 'Reactivate account'} onCancel={() => setAct(null)} onConfirm={async () => { const a = act; setAct(null); try { await patch(`/admin/users/${a.u.id}/${a.kind}`); toast(a.kind === 'suspend' ? 'Account suspended.' : 'Account reactivated.'); load(); } catch (x) { toast(x instanceof ApiError ? x.message : 'Could not update.', 'error'); } }} />}
    {reset && <Modal title={`Reset password for ${reset.u.firstName}`} onClose={() => setReset(null)}><form onSubmit={doReset} className="space-y-4"><p className="text-slate-600">Set a temporary password. They must change it the next time they sign in.</p><Field label="Temporary password"><input className={input} value={reset.pw} onChange={(e) => setReset({ ...reset, pw: e.target.value })} /></Field><Rules pw={reset.pw} />{reset.err && <p role="alert" className="text-sm text-rose-600">{reset.err}</p>}<div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setReset(null)}>Cancel</button><button className={`${blueButton} flex-1`}>Set temporary password</button></div></form></Modal>}
    {create && <Modal title="New moderator" onClose={() => setCreate(null)}><form onSubmit={doCreate} className="space-y-4">
      <div className="grid grid-cols-2 gap-3"><Field label="First name"><input className={input} value={create.firstName} onChange={(e) => setCreate({ ...create, firstName: e.target.value })} /></Field><Field label="Last name"><input className={input} value={create.lastName} onChange={(e) => setCreate({ ...create, lastName: e.target.value })} /></Field></div>
      <Field label="Email"><input type="email" className={input} value={create.email} onChange={(e) => setCreate({ ...create, email: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Role"><select className={input} value={create.role} onChange={(e) => setCreate({ ...create, role: e.target.value, assignedProviderId: '' })}><option value="airline_moderator">Airline moderator</option><option value="hotel_moderator">Hotel moderator</option></select></Field>
        <Field label={create.role === 'airline_moderator' ? 'Airline' : 'Hotel'}><select className={input} value={create.assignedProviderId} onChange={(e) => setCreate({ ...create, assignedProviderId: e.target.value })}><option value="">Choose…</option>{(create.role === 'airline_moderator' ? providers.airline : providers.hotel).map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</select></Field></div>
      <Field label="Temporary password"><input className={input} value={create.temporaryPassword} onChange={(e) => setCreate({ ...create, temporaryPassword: e.target.value })} /></Field><Rules pw={create.temporaryPassword} />
      {create.err && <p role="alert" className="text-sm text-rose-600">{create.err}</p>}
      <div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setCreate(null)}>Cancel</button><button className={`${blueButton} flex-1`}>Create moderator</button></div></form></Modal>}
  </>;
}
