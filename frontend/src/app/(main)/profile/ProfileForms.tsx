'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Field, PageTitle, Modal, Skeleton, Icon } from '@/components/ui';
import { card, input, blueButton, ghostButton, dangerButton } from '@/components/styles';
import { useAuth, useToast } from '@/components/providers';
import { get, patch, del, ApiError } from '@/lib/api';
import { Rules, pwRules } from '../../(auth)/AuthLayout';

type Profile = { firstName: string; lastName: string; email: string; role: string; phoneNumber: string; preferredCurrency: string };

export function ProfileForms() {
  const { reload, logout } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [p, setP] = useState<Profile | null>(null);
  const [currencies, setCurrencies] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [pwError, setPwError] = useState('');
  const [deact, setDeact] = useState(false);
  const [typed, setTyped] = useState('');
  useEffect(() => { get<Profile>('/users/profile').then(setP); get<{ items: string[] }>('/reference-data/currencies').then((c) => setCurrencies(c.items)).catch(() => {}); }, []);
  if (!p) return <Skeleton rows={2} />;

  async function save(e: React.FormEvent) {
    e.preventDefault(); setErrors({});
    const errs: Record<string, string> = {};
    if (!p!.firstName.trim()) errs.firstName = 'Enter your first name.';
    if (!p!.lastName.trim()) errs.lastName = 'Enter your last name.';
    if (p!.phoneNumber && !/^\+?[0-9 ()-]{7,20}$/.test(p!.phoneNumber)) errs.phoneNumber = 'Use digits, spaces and an optional leading +.';
    if (Object.keys(errs).length) return setErrors(errs);
    try {
      await patch('/users/profile', { firstName: p!.firstName.trim(), lastName: p!.lastName.trim(), phoneNumber: p!.phoneNumber.trim(), preferredCurrency: p!.preferredCurrency });
      toast('Profile saved.'); reload();
    } catch (x) { toast(x instanceof ApiError ? x.message : 'Could not save.', 'error'); }
  }
  async function changePw(e: React.FormEvent) {
    e.preventDefault(); setPwError('');
    if (!pwRules(pw.newPassword).every(([, ok]) => ok)) return setPwError('The new password doesn’t meet the rules.');
    if (pw.newPassword !== pw.confirm) return setPwError('The new passwords don’t match.');
    try { await patch('/users/change-password', { currentPassword: pw.currentPassword, newPassword: pw.newPassword }); setPw({ currentPassword: '', newPassword: '', confirm: '' }); toast('Password changed.'); }
    catch (x) { setPwError(x instanceof ApiError ? x.message : 'Could not change the password.'); }
  }
  async function deactivate() {
    try { await del('/users/profile', { confirmed: true }); await logout(); router.push('/?deactivated=1'); }
    catch (x) { toast(x instanceof ApiError ? x.message : 'Could not deactivate.', 'error'); }
  }
  const set = (k: keyof Profile, v: string) => setP({ ...p, [k]: v });
  return <>
    <PageTitle eyebrow="Your account" title="Profile & settings" />
    <div className="grid gap-6 xl:grid-cols-2">
      <form onSubmit={save} noValidate className={`${card} space-y-4 p-6`}><h2 className="text-lg font-bold">Personal details</h2>
        <div className="grid gap-4 md:grid-cols-2"><Field label="First name" error={errors.firstName}><input className={input} autoComplete="given-name" value={p.firstName} onChange={(e) => set('firstName', e.target.value)} /></Field><Field label="Last name" error={errors.lastName}><input className={input} autoComplete="family-name" value={p.lastName} onChange={(e) => set('lastName', e.target.value)} /></Field></div>
        <Field label="Email" hint="Your sign-in email can’t be changed here."><input className={`${input} bg-slate-50 text-slate-500`} value={p.email} readOnly /></Field>
        <div className="grid gap-4 md:grid-cols-2"><Field label="Phone number" hint="Optional" error={errors.phoneNumber}><input className={input} type="tel" autoComplete="tel" value={p.phoneNumber ?? ''} onChange={(e) => set('phoneNumber', e.target.value)} /></Field>
          <Field label="Preferred currency" hint="Used for itinerary budget totals. Payments are always in EGP."><select className={input} value={p.preferredCurrency} onChange={(e) => set('preferredCurrency', e.target.value)}>{(currencies.length ? currencies : [p.preferredCurrency]).map((c) => <option key={c}>{c}</option>)}</select></Field></div>
        <button className={blueButton}>Save changes</button></form>
      <div className="space-y-6">
        <form onSubmit={changePw} className={`${card} space-y-4 p-6`}><h2 className="text-lg font-bold">Change password</h2>
          <Field label="Current password"><input type="password" autoComplete="current-password" className={input} value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} required /></Field>
          <Field label="New password"><input type="password" autoComplete="new-password" className={input} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} required /></Field>
          <Rules pw={pw.newPassword} />
          <Field label="Confirm new password"><input type="password" autoComplete="new-password" className={input} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required /></Field>
          {pwError && <p role="alert" className="text-sm font-medium text-rose-600">{pwError}</p>}
          <button className={blueButton}>Update password</button></form>
        {p.role === 'traveler' && <div className={`${card} border-rose-200 p-6`}><h2 className="text-lg font-bold text-rose-700">Deactivate account</h2><p className="mt-2 text-slate-600">You’ll be signed out and won’t be able to sign in again. Upcoming bookings aren’t cancelled automatically.</p><button className={`${ghostButton} mt-4 text-rose-600`} onClick={() => setDeact(true)}>Deactivate my account</button></div>}
      </div>
    </div>
    {deact && <Modal title="Deactivate your account?" onClose={() => setDeact(false)}><div className="flex gap-3 rounded-2xl bg-rose-50 p-5 text-rose-900"><Icon name="alert" className="mt-0.5 h-5 w-5" /><p>This signs you out and blocks future sign-ins. Type <strong>DEACTIVATE</strong> to confirm.</p></div><input aria-label="Type DEACTIVATE to confirm" className={`${input} mt-4`} value={typed} onChange={(e) => setTyped(e.target.value)} /><div className="mt-6 flex gap-3"><button className={ghostButton} onClick={() => setDeact(false)}>Keep my account</button><button disabled={typed !== 'DEACTIVATE'} className={`${dangerButton} flex-1 disabled:opacity-50`} onClick={deactivate}>Deactivate</button></div></Modal>}
  </>;
}
