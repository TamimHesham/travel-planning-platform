import Link from 'next/link';
import { Icon } from '@/components/ui';
import { blueButton } from '@/components/styles';

export default function Forbidden() {
  return <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-10 text-center"><span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-rose-600"><Icon name="lock" className="h-8 w-8" /></span><h1 className="mt-5 text-2xl font-bold">This area isn’t for your account.</h1><p className="mt-3 text-slate-600">You’re signed in, but your role doesn’t have access to this page.</p><Link href="/" className={`${blueButton} mt-6 inline-flex items-center`}>Go home</Link></div>;
}
