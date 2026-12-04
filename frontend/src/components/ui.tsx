'use client';
import { button, blueButton, ghostButton, dangerButton, card, type Tone } from './styles';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

// ---------- Icons (demo set + additions in the same stroke style) ----------
export type IconName =
  | 'compass' | 'grid' | 'case' | 'heart' | 'plane' | 'hotel' | 'map' | 'calendar' | 'users' | 'search'
  | 'arrow' | 'chevron' | 'bell' | 'help' | 'close' | 'check' | 'swap' | 'star' | 'shield' | 'globe' | 'menu'
  | 'route' | 'pen' | 'user' | 'lock' | 'card' | 'ticket' | 'bag' | 'filter' | 'plus' | 'trash' | 'flag'
  | 'chart' | 'bed' | 'clock' | 'download' | 'image' | 'logout' | 'message' | 'copy' | 'eye' | 'ban' | 'refresh'
  | 'wallet' | 'list' | 'up' | 'down' | 'settings' | 'building' | 'info' | 'alert';

export function Icon({ name, className = 'w-5 h-5' }: { name: IconName; className?: string }) {
  const paths: Record<IconName, ReactNode> = {
    compass: <><circle cx="12" cy="12" r="9" /><path d="m16 8-2.5 5.5L8 16l2.5-5.5Z" /></>,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    case: <><rect x="4" y="7" width="16" height="14" rx="3" /><path d="M9 7V4h6v3M8 11v6m8-6v6" /></>,
    heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />,
    plane: <path d="m22 2-7 20-4-9-9-4 20-7ZM11 13l5-5" />,
    hotel: <path d="M4 21V3h12v18M2 21h20M16 9h4v12M8 7h4m-4 4h4m-4 4h4m-3 6v-3h2v3" />,
    map: <><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M16 3v4M8 3v4M3 11h18m-13 4h2m4 0h2" /></>,
    users: <><circle cx="9" cy="7" r="3" /><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5v2" /></>,
    search: <><circle cx="10.5" cy="10.5" r="7" /><path d="m16 16 5 5" /></>,
    arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
    chevron: <path d="m9 5 7 7-7 7" />,
    bell: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 5m0 3h.01" /></>,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    check: <path d="m5 12 4 4L19 6" />,
    swap: <path d="M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4" />,
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z" />,
    shield: <><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z" /><path d="m8 12 3 3 5-6" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" /></>,
    menu: <path d="M4 6h16M4 12h16M4 18h16" />,
    route: <><circle cx="6" cy="19" r="2" /><circle cx="18" cy="5" r="2" /><path d="M8 19h8a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h8" /></>,
    pen: <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Zm9.5-13.5 4 4" />,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    lock: <><rect x="4" y="10" width="16" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
    card: <><rect x="2.5" y="5" width="19" height="14" rx="3" /><path d="M2.5 10h19M6 15h4" /></>,
    ticket: <path d="M3 8a2 2 0 0 0 0 4v0a2 2 0 0 1 0 4v2h18v-2a2 2 0 0 1 0-4v0a2 2 0 0 0 0-4V6H3v2Zm11-2v12" />,
    bag: <><rect x="5" y="7" width="14" height="13" rx="3" /><path d="M9 7V5a3 3 0 0 1 6 0v2M9 20v1m6-1v1" /></>,
    filter: <path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z" />,
    plus: <path d="M12 5v14M5 12h14" />,
    trash: <path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
    flag: <path d="M5 21V4m0 0h11l-2 4 2 4H5" />,
    chart: <path d="M4 20V10m6 10V4m6 16v-7m4 7H2" />,
    bed: <path d="M3 18V6m0 7h18v5M3 18h18M7 13v-2a2 2 0 0 1 2-2h3v4m0-4h5a4 4 0 0 1 4 4" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    download: <path d="M12 4v11m-5-5 5 5 5-5M4 20h16" />,
    image: <><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 9" /></>,
    logout: <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h10" />,
    message: <path d="M4 5h16v11H9l-5 4V5Z" />,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
    eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
    ban: <><circle cx="12" cy="12" r="9" /><path d="m5.6 5.6 12.8 12.8" /></>,
    refresh: <path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4m-4 5a8 8 0 0 0 14.9 3M20 20v-4h-4" />,
    wallet: <><path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11" /><path d="M16 13h2" /></>,
    list: <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
    up: <path d="m6 15 6-6 6 6" />,
    down: <path d="m6 9 6 6 6-6" />,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z" /></>,
    building: <path d="M3 21h18M5 21V5l7-2v18m0-12h7v12M8 8h1m-1 4h1m-1 4h1m6-4h1m-1 4h1" />,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-9h.01" /></>,
    alert: <><path d="M10.3 3.9 2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4m0 4h.01" /></>,
  };
  return <svg className={`${className} shrink-0`} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

// ---------- Buttons (exact demo tokens) ----------


export function Picture({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return failed
    ? <div className={`${className} flex items-center justify-center bg-blue-100 text-blue-700`} role="img" aria-label={alt}><Icon name="globe" className="h-14 w-14" /></div>
    : <img src={src} alt={alt} className={className} onError={() => setFailed(true)} />;
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  // Keep the latest onClose without re-running the effect: callers pass a new arrow function on every render,
  // and re-running would move focus back to the dialog after every keystroke.
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const old = document.activeElement as HTMLElement;
    box.current?.focus();
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') close.current();
      if (event.key !== 'Tab') return;
      const items = box.current?.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex="0"]');
      if (!items?.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); old?.focus(); };
  }, []);
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-5 backdrop-blur-sm" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="dialog-title" className={`max-h-[90vh] w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} overflow-y-auto rounded-3xl bg-white p-7 shadow-2xl outline-none`}>
      <div className="mb-6 flex items-center justify-between gap-4"><h2 id="dialog-title" className="text-2xl font-bold tracking-tight">{title}</h2><button aria-label="Close dialog" className={`${button} px-3 hover:bg-slate-100`} onClick={onClose}><Icon name="close" /></button></div>{children}
    </div>
  </div>;
}

/** Confirmation before destructive actions (GEN requirement). */
export function Confirm({ title, body, action, danger = true, onCancel, onConfirm }: { title: string; body: ReactNode; action: string; danger?: boolean; onCancel: () => void; onConfirm: () => void }) {
  return <Modal title={title} onClose={onCancel}>
    <div className="flex gap-4 rounded-2xl bg-rose-50 p-5 text-rose-900"><Icon name="alert" className="mt-0.5 h-5 w-5" /><div className="leading-relaxed">{body}</div></div>
    <div className="mt-6 flex gap-3"><button className={ghostButton} onClick={onCancel}>Keep it</button><button className={`${danger ? dangerButton : blueButton} flex-1`} onClick={onConfirm}>{action}</button></div>
  </Modal>;
}

export function SearchField({ label, icon, children }: { label: string; icon: IconName; children: ReactNode }) {
  return <div className="flex min-h-16 min-w-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 focus-within:border-blue-600 focus-within:ring-1 focus-within:ring-blue-600"><Icon name={icon} className="h-4.5 w-4.5 text-slate-600" /><div className="min-w-0 flex-1"><p className="mb-1 text-xs text-slate-600">{label}</p>{children}</div></div>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return <label className="block font-medium">{label}<div className="mt-2">{children}</div>{error ? <p className="mt-1.5 text-xs font-medium text-rose-600">{error}</p> : hint ? <p className="mt-1.5 text-xs font-normal text-slate-500">{hint}</p> : null}</label>;
}

const tones: Record<Tone, string> = {
  blue: 'bg-blue-50 text-blue-700', green: 'bg-emerald-50 text-emerald-700', amber: 'bg-amber-50 text-amber-800',
  red: 'bg-rose-50 text-rose-700', slate: 'bg-slate-100 text-slate-700', purple: 'bg-violet-50 text-violet-700',
};
export function Badge({ tone = 'blue', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}

export function PageTitle({ eyebrow, title, accent, aside }: { eyebrow: string; title: string; accent?: boolean; aside?: ReactNode }) {
  return <div className="mb-7 flex flex-wrap items-center justify-between gap-4"><div><p className="mb-1.5 text-sm text-slate-600">{eyebrow}</p><h1 className="text-3xl font-bold tracking-[-1px] md:text-[32px]">{title}{accent && <span className="text-blue-600"> ✦</span>}</h1></div>{aside ?? <span className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-600"><Icon name="calendar" className="h-4 w-4" />{new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>}</div>;
}

export function SectionHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-xl font-bold tracking-[-0.5px]">{title}</h2>{sub && <p className="mt-1.5 text-sm text-slate-600">{sub}</p>}</div>{action}</div>;
}

export function Empty({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center"><Icon name={icon} className="mx-auto mb-4 h-9 w-9 text-blue-600" /><h3 className="text-lg font-bold">{title}</h3><p className="mx-auto mt-2 max-w-md text-slate-600">{body}</p>{action && <div className="mt-5">{action}</div>}</div>;
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return <div className="space-y-4" aria-busy="true" aria-label="Loading">{Array.from({ length: rows }).map((_, i) => <div key={i} className={`${card} flex animate-pulse items-center gap-5 p-6`}><div className="h-12 w-12 rounded-xl bg-slate-100" /><div className="flex-1 space-y-2"><div className="h-3 w-1/3 rounded bg-slate-100" /><div className="h-3 w-2/3 rounded bg-slate-100" /></div><div className="h-10 w-24 rounded-xl bg-slate-100" /></div>)}</div>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900"><Icon name="alert" /><p className="flex-1">{message}</p><button className={`${button} border border-rose-200 bg-white text-rose-700 hover:bg-rose-100`} onClick={onRetry}><span className="flex items-center gap-2"><Icon name="refresh" className="h-4 w-4" />Try again</span></button></div>;
}

export function Tabs<T extends string>({ items, value, onChange }: { items: readonly T[]; value: T; onChange: (v: T) => void }) {
  return <div className="mb-5 flex gap-5 overflow-x-auto border-b border-slate-200" role="tablist">{items.map(t => <button key={t} role="tab" aria-selected={value === t} onClick={() => onChange(t)} className={`min-h-11 shrink-0 cursor-pointer border-b-2 px-1 pb-3 font-semibold focus-visible:ring-2 focus-visible:ring-blue-600 ${value === t ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-600 hover:text-blue-600'}`}>{t}</button>)}</div>;
}

export function Chips<T extends string>({ items, value, onChange }: { items: readonly T[]; value: T; onChange: (v: T) => void }) {
  return <div className="flex flex-wrap gap-2">{items.map(c => <button key={c} aria-pressed={value === c} onClick={() => onChange(c)} className={`${button} min-h-10 rounded-full px-4 text-sm ${value === c ? 'bg-[#e9efff] text-blue-700' : 'text-slate-600 hover:bg-slate-200/70'}`}>{c}</button>)}</div>;
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return <ol className="mb-7 flex flex-wrap items-center gap-3">{steps.map((s, i) => <li key={s} className="flex items-center gap-3"><span className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${i < current ? 'bg-emerald-100 text-emerald-700' : i === current ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500'}`}>{i < current ? <Icon name="check" className="h-4 w-4" /> : i + 1}</span><span className={`font-semibold ${i === current ? 'text-[#17223b]' : 'text-slate-500'}`}>{s}</span>{i < steps.length - 1 && <span className="mx-1 h-px w-10 bg-slate-200" />}</li>)}</ol>;
}

export function Stat({ label, value, icon, note }: { label: string; value: string; icon: IconName; note?: string }) {
  return <div className={`${card} p-5`}><div className="flex items-center justify-between"><p className="text-sm text-slate-600">{label}</p><span className="rounded-xl bg-blue-50 p-2.5 text-blue-600"><Icon name={icon} className="h-5 w-5" /></span></div><p className="mt-3 text-2xl font-bold tracking-tight">{value}</p>{note && <p className="mt-1 text-xs text-slate-500">{note}</p>}</div>;
}

export function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty?: string }) {
  return <div className={`${card} overflow-x-auto`}><table className="w-full min-w-[640px] text-left"><thead><tr className="border-b border-slate-200 text-xs tracking-wider text-slate-500 uppercase">{head.map(h => <th key={h} className="px-5 py-3.5 font-semibold">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">{r.map((c, j) => <td key={j} className="px-5 py-4 align-middle">{c}</td>)}</tr>)}</tbody></table>{!rows.length && <p className="p-10 text-center text-slate-500">{empty ?? 'Nothing here yet.'}</p>}</div>;
}

export function Pagination({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  return <nav className="mt-5 flex items-center justify-between text-sm text-slate-600" aria-label="Pagination"><span>Page {page} of {pages}</span><div className="flex gap-2"><button className={ghostButton} disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button><button className={ghostButton} disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button></div></nav>;
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex min-h-11 cursor-pointer items-center gap-3 font-medium"><span className={`relative h-6 w-11 rounded-full transition-colors ${checked ? 'bg-blue-600' : 'bg-slate-300'}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-5.5' : 'left-0.5'}`} /></span>{label}</button>;
}

