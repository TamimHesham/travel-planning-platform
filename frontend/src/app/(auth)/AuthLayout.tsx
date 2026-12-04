import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '@/components/ui';

export function AuthLayout({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
    <div className="flex flex-col px-6 py-8 md:px-16">
      <Link href="/" className="flex min-h-11 items-center gap-2.5 self-start text-[29px] font-extrabold tracking-[-1.3px]"><span className="flex h-10 w-10 -rotate-12 items-center justify-center rounded-[13px] bg-blue-600 text-white"><Icon name="plane" className="h-6 w-6" /></span>roam<span className="-ml-2 text-blue-600">.</span></Link>
      <main className="mx-auto my-auto w-full max-w-md py-10"><h1 className="text-3xl font-bold tracking-[-1px]">{title}</h1><p className="mt-2 text-slate-600">{sub}</p><div className="mt-8">{children}</div></main>
    </div>
    <div className="relative hidden overflow-hidden lg:block">
      
      <img src="/images/amalfi-coast.jpg" alt="The Amalfi Coast at sunset" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#052943]/80 to-transparent" />
      <div className="absolute bottom-0 p-12 text-white"><p className="text-xs font-semibold tracking-[2px]">LESS ROUTINE. MORE ROAMING.</p><p className="mt-3 text-[40px] leading-[1.1] font-semibold tracking-[-1.5px]">Somewhere new.<br />Something unforgettable.</p></div>
    </div>
  </div>;
}

export const pwRules = (pw: string) => [['At least 8 characters', pw.length >= 8], ['At least one letter', /[A-Za-z]/.test(pw)], ['At least one digit', /\d/.test(pw)]] as const;
export function Rules({ pw }: { pw: string }) {
  return <ul className="grid grid-cols-3 gap-2 text-xs">{pwRules(pw).map(([l, v]) => <li key={l} className={`flex items-center gap-1.5 ${v ? 'text-emerald-700' : 'text-slate-500'}`}><Icon name={v ? 'check' : 'close'} className="h-3.5 w-3.5" />{l}</li>)}</ul>;
}
