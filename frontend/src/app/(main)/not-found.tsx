import Link from 'next/link';
import { Icon } from '@/components/ui';
import { blueButton } from '@/components/styles';

export default function NotFound() {
  return <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-10 text-center"><span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600"><Icon name="compass" className="h-8 w-8" /></span><h1 className="mt-5 text-2xl font-bold">We couldn’t find that page.</h1><p className="mt-3 text-slate-600">It may have moved, been removed, or never existed.</p><Link href="/" className={`${blueButton} mt-6 inline-flex items-center`}>Back to Discover</Link></div>;
}
