'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Field } from '@/components/ui';
import { blueButton, input } from '@/components/styles';
import { patch, post, ApiError } from '@/lib/api';
import { useAuth, roleHome } from '@/components/providers';
import { AuthLayout, pwRules, Rules } from '../AuthLayout';

// ACC-07a / ACC-13: accounts given a temporary password must set their own first.
export default function ChangePasswordPage() {
  const router = useRouter();
  const { user, reload } = useAuth();
  const [current, setCurrent] = useState('');
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = pwRules(pw).every(([, v]) => v) && pw === confirm && current;
  return <AuthLayout title="Set a new password." sub="You signed in with a temporary password. Choose your own to continue.">
    <form className="space-y-5" onSubmit={async (e) => {
      e.preventDefault();
      if (!ok || !user) return;
      setBusy(true);
      setError('');
      try {
        await patch('/users/change-password', { currentPassword: current, newPassword: pw });
        await post('/auth/login', { email: user.email, password: pw });
        const me = await reload();
        router.replace(me ? roleHome[me.role] : '/login');
        router.refresh();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Something went wrong.');
      } finally {
        setBusy(false);
      }
    }}>
      <Field label="Temporary password"><input type="password" required value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" className={input} /></Field>
      <Field label="New password"><input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" className={input} /></Field>
      <Rules pw={pw} />
      <Field label="Confirm new password" error={confirm && confirm !== pw ? 'Passwords don’t match.' : ''}><input type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" className={input} /></Field>
      {error && <p role="alert" className="text-sm font-medium text-rose-600">{error}</p>}
      <button disabled={!ok || busy} className={`${blueButton} w-full`}>{busy ? 'Saving…' : 'Save and continue'}</button>
    </form>
  </AuthLayout>;
}
