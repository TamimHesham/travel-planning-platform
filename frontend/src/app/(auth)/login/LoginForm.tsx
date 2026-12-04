'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Icon, Field } from '@/components/ui';
import { blueButton, input } from '@/components/styles';
import { post, ApiError } from '@/lib/api';
import { useAuth, roleHome } from '@/components/providers';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next');
  const { reload } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const go = async () => {
    const me = await reload();
    if (!me) return false;
    if (me.mustChangePassword) router.replace('/change-password');
    else router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : roleHome[me.role]);
    router.refresh();
    return true;
  };

  // A short-lived access cookie may have expired while the refresh cookie is still valid.
  useEffect(() => {
    if (!next) return;
    fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' }).then((r) => r.ok && go()).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <form className="space-y-5" onSubmit={async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post('/auth/login', { email, password });
      await go();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }}>
    {next && !error && <div className="flex gap-3 rounded-xl bg-blue-50 p-4 text-blue-900"><Icon name="lock" className="h-5 w-5" /><p>Sign in to continue. We’ll take you right back.</p></div>}
    {params.get('expired') && <div className="flex gap-3 rounded-xl bg-blue-50 p-4 text-blue-900"><Icon name="clock" className="h-5 w-5" /><p>You were signed out after 30 minutes of inactivity. Please sign in again.</p></div>}
    {error && <div role="alert" className={`flex gap-3 rounded-xl p-4 ${/lock/i.test(error) ? 'bg-amber-50 text-amber-900' : 'bg-rose-50 text-rose-900'}`}><Icon name={/lock/i.test(error) ? 'lock' : /suspend/i.test(error) ? 'ban' : 'alert'} className="h-5 w-5 shrink-0" /><p>{error}</p></div>}
    <Field label="Email"><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className={input} /></Field>
    <Field label="Password"><input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className={input} /></Field>
    <p className="text-xs text-slate-500">Forgot your password? Contact support — an administrator can issue you a temporary one.</p>
    <button disabled={busy} className={`${blueButton} w-full`}>{busy ? 'Signing in…' : 'Sign in'}</button>
    <p className="text-center text-slate-600">New to roam.? <Link className="font-semibold text-blue-600" href="/register">Create an account</Link></p>
  </form>;
}
