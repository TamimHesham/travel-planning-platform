'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Field } from '@/components/ui';
import { blueButton, input } from '@/components/styles';
import { post, ApiError } from '@/lib/api';
import { useAuth } from '@/components/providers';
import { pwRules, Rules } from '../AuthLayout';

export function RegisterForm() {
  const router = useRouter();
  const { reload } = useAuth();
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', password: '' });
  const [consent, setConsent] = useState(false);
  const [tried, setTried] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const pwOk = pwRules(f.password).every(([, v]) => v);
  const emailOk = /^\S+@\S+\.\S+$/.test(f.email);
  const emailErr = errors.find((e) => /email/i.test(e));
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return <form noValidate className="space-y-5" onSubmit={async (e) => {
    e.preventDefault();
    setTried(true);
    setErrors([]);
    if (!f.firstName.trim() || !f.lastName.trim() || !emailOk || !pwOk || !consent) return;
    setBusy(true);
    try {
      await post('/auth/register', { ...f, email: f.email.trim(), acceptTerms: true });
      await post('/auth/login', { email: f.email.trim(), password: f.password });
      await reload();
      router.replace('/');
      router.refresh();
    } catch (err) {
      setErrors(err instanceof ApiError ? err.details ?? [err.message] : ['Something went wrong. Please try again.']);
    } finally {
      setBusy(false);
    }
  }}>
    <div className="grid grid-cols-2 gap-4"><Field label="First name" error={tried && !f.firstName.trim() ? 'Required' : ''}><input value={f.firstName} onChange={set('firstName')} autoComplete="given-name" className={input} /></Field><Field label="Last name" error={tried && !f.lastName.trim() ? 'Required' : ''}><input value={f.lastName} onChange={set('lastName')} autoComplete="family-name" className={input} /></Field></div>
    <Field label="Email" error={emailErr ?? (tried && !emailOk ? 'Enter a valid email address.' : '')}><input type="email" value={f.email} onChange={set('email')} autoComplete="email" className={`${input} ${emailErr ? 'border-rose-400' : ''}`} /></Field>
    <Field label="Password" error={tried && !pwOk ? 'Password doesn’t meet the rules below.' : ''}><input type="password" value={f.password} onChange={set('password')} autoComplete="new-password" className={input} /></Field>
    <Rules pw={f.password} />
    <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-4 w-4 accent-blue-600" /><span>I agree to the Terms of Service and Privacy Policy.</span></label>
    {tried && !consent && <p className="-mt-3 text-xs font-medium text-rose-600">You need to accept the terms to create an account.</p>}
    {errors.filter((e) => e !== emailErr).map((e) => <p key={e} role="alert" className="text-sm font-medium text-rose-600">{e}</p>)}
    <button disabled={busy} className={`${blueButton} w-full`}>{busy ? 'Creating your account…' : 'Create account'}</button>
    <p className="text-center text-slate-600">Already have an account? <Link className="font-semibold text-blue-600" href="/login">Sign in</Link></p>
  </form>;
}
