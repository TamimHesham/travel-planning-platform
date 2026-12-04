'use client';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Icon, Modal } from '@/components/ui';
import { button, blueButton, softButton } from '@/components/styles';
import type { IconName } from '@/components/ui';
import { useAuth } from '@/components/providers';
import type { Role } from '@/components/providers';
import { get, patch } from '@/lib/api';
import { initials, dateTime } from '@/lib/format';

type NavItem = { label: string; icon: IconName; href: string };
type Group = { section: string; items: NavItem[] };

const nav: Record<Role | 'guest', Group[]> = {
  guest: [
    { section: 'LET’S EXPLORE', items: [{ label: 'Discover', icon: 'grid', href: '/' }, { label: 'Flights', icon: 'plane', href: '/flights' }, { label: 'Hotels', icon: 'hotel', href: '/hotels' }] },
    { section: 'COMMUNITY', items: [{ label: 'Public itineraries', icon: 'compass', href: '/explore' }, { label: 'Stories', icon: 'pen', href: '/blog' }] },
  ],
  traveler: [
    { section: 'YOUR WORKSPACE', items: [{ label: 'Discover', icon: 'grid', href: '/' }, { label: 'My trips', icon: 'case', href: '/trips' }, { label: 'Itineraries', icon: 'route', href: '/itineraries' }] },
    { section: 'LET’S EXPLORE', items: [{ label: 'Flights', icon: 'plane', href: '/flights' }, { label: 'Hotels', icon: 'hotel', href: '/hotels' }] },
    { section: 'COMMUNITY', items: [{ label: 'Public itineraries', icon: 'compass', href: '/explore' }, { label: 'Stories', icon: 'pen', href: '/blog' }, { label: 'My stories', icon: 'list', href: '/blog/mine' }] },
  ],
  airline_moderator: [
    { section: 'YOUR AIRLINE', items: [{ label: 'Overview', icon: 'chart', href: '/airline' }, { label: 'Flights', icon: 'plane', href: '/airline/flights' }, { label: 'Policies', icon: 'shield', href: '/airline/policies' }, { label: 'Airline profile', icon: 'building', href: '/airline/profile' }] },
  ],
  hotel_moderator: [
    { section: 'YOUR HOTEL', items: [{ label: 'Overview', icon: 'chart', href: '/hotel-admin' }, { label: 'Rooms', icon: 'bed', href: '/hotel-admin/rooms' }, { label: 'Availability', icon: 'calendar', href: '/hotel-admin/availability' }, { label: 'Reservations', icon: 'list', href: '/hotel-admin/reservations' }, { label: 'Hotel & policies', icon: 'building', href: '/hotel-admin/settings' }] },
  ],
  admin: [
    { section: 'ADMINISTRATION', items: [{ label: 'Overview', icon: 'chart', href: '/admin' }, { label: 'Accounts', icon: 'users', href: '/admin/accounts' }, { label: 'Providers', icon: 'building', href: '/admin/providers' }, { label: 'Bookings', icon: 'ticket', href: '/admin/bookings' }] },
    { section: 'TRUST & SAFETY', items: [{ label: 'Reports', icon: 'flag', href: '/admin/reports' }, { label: 'Audit log', icon: 'list', href: '/admin/audit' }, { label: 'Stories', icon: 'pen', href: '/blog' }] },
  ],
};

const roleLabel: Record<Role, string> = { traveler: 'Personal workspace', admin: 'Platform administrator', airline_moderator: 'Airline moderator', hotel_moderator: 'Hotel moderator' };

type Notification = { _id: string; title: string; message: string; isRead: boolean; createdAt: string };

function isActive(path: string, href: string, all: string[]) {
  if (href === '/') return path === '/';
  if (path === href) return true;
  // the most specific matching nav entry wins
  return path.startsWith(href + '/') && !all.some((h) => h !== href && h.startsWith(href) && (path === h || path.startsWith(h + '/')));
}

export function Shell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const [mobileNav, setMobileNav] = useState(false);
  const [bell, setBell] = useState(false);
  const [menu, setMenu] = useState(false);
  const [help, setHelp] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<Notification[] | null>(null);

  // Forced password change (ACC-07a / ACC-13).
  useEffect(() => {
    if (user?.mustChangePassword && path !== '/change-password') router.replace('/change-password');
  }, [user, path, router]);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    const load = () => get<{ unread: number }>('/notifications/unread-count').then((r) => alive && setUnread(r.unread)).catch(() => undefined);
    void load();
    const t = setInterval(load, 60000);
    window.addEventListener('notifications-changed', load);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener('notifications-changed', load);
    };
  }, [user, path]);

  useEffect(() => {
    setMobileNav(false);
    setBell(false);
    setMenu(false);
  }, [path]);

  const openBell = async () => {
    setBell((b) => !b);
    setMenu(false);
    const r = await get<{ data: Notification[] }>('/notifications', { page: 1 }).catch(() => ({ data: [] }));
    setItems(r.data.slice(0, 4));
  };
  const markAll = async () => {
    await patch('/notifications/read-all').catch(() => undefined);
    setUnread(0);
    setItems((i) => i?.map((n) => ({ ...n, isRead: true })) ?? null);
  };

  const groups = nav[user?.role ?? 'guest'];
  const allHrefs = groups.flatMap((g) => g.items.map((i) => i.href));
  const current = groups.flatMap((g) => g.items).find((i) => isActive(path, i.href, allHrefs));
  const name = user ? `${user.firstName} ${user.lastName}` : 'Guest';
  const home = user ? groups[0].items[0].href : '/';

  return <div className="min-h-screen overflow-x-hidden">
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-lg focus:bg-slate-900 focus:px-3 focus:py-2 focus:text-white">Skip to content</a>
    {mobileNav && <button aria-label="Close navigation" className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden" onClick={() => setMobileNav(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-57 flex-col overflow-y-auto border-r border-slate-200/80 bg-white px-5 py-8 transition-transform lg:translate-x-0 ${mobileNav ? 'translate-x-0' : '-translate-x-full'}`}>
      <Link href={home} className="mb-10 flex min-h-11 items-center gap-2.5 px-3 text-[29px] font-extrabold tracking-[-1.3px]"><span className="flex h-10 w-10 -rotate-12 items-center justify-center rounded-[13px] bg-blue-600 text-white"><Icon name="plane" className="h-6 w-6" /></span>roam<span className="-ml-2 text-blue-600">.</span></Link>
      {groups.map((group, gi) => <div key={group.section} className={gi ? 'mt-8' : ''}>
        <p className="mb-3 px-4 text-xs font-semibold tracking-[1.7px] text-slate-600">{group.section}</p>
        <nav className="space-y-2" aria-label={group.section}>{group.items.map((item) => {
          const active = isActive(path, item.href, allHrefs);
          return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined} className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-4 text-left font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none ${active ? gi === 0 ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/15' : 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'}`}><Icon name={item.icon} />{item.label}</Link>;
        })}</nav>
      </div>)}
      <div className="mt-auto pt-10">
        {!user && !loading
          ? <div className="rounded-2xl bg-[#eff4ff] p-4 pt-6"><span className="mb-3 inline-flex rounded-xl bg-white p-2.5 text-blue-600"><Icon name="user" className="h-6 w-6" /></span><h3 className="font-bold">Your trips, all in one place.</h3><p className="mt-2 text-sm leading-relaxed text-slate-600">Sign in to book, plan and share.</p><Link href={`/login?next=${encodeURIComponent(path)}`} className={`${blueButton} mt-4 flex w-full items-center justify-center px-3`}>Sign in</Link></div>
          : <div className="rounded-2xl bg-[#eff4ff] p-4 pt-6"><span className="mb-3 inline-flex rounded-xl bg-white p-2.5 text-blue-600"><Icon name="globe" className="h-6 w-6" /></span><h3 className="font-bold">A little help to go far.</h3><p className="mt-2 text-sm leading-relaxed text-slate-600">Your next adventure, minus the questions.</p><button onClick={() => setHelp(true)} className={`${softButton} mt-4 w-full px-3`}>Visit help center</button></div>}
        {user && <div className="mt-6 flex items-center gap-3 border-t border-slate-100 px-2 pt-6"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-orange-100 font-bold text-orange-900">{initials(name)}</span><div className="min-w-0"><p className="truncate font-semibold">{name}</p><p className="text-xs text-slate-600">{roleLabel[user.role]}</p></div></div>}
      </div>
    </aside>

    <div className="lg:ml-57">
      <header className="sticky top-0 z-20 flex min-h-23 items-center justify-between gap-4 border-b border-slate-200/80 bg-white px-5 md:px-9">
        <div className="flex items-center gap-3"><button aria-label="Open navigation" onClick={() => setMobileNav(true)} className={`${button} px-2 lg:hidden`}><Icon name="menu" /></button><span className="hidden text-slate-600 sm:inline">{user && user.role !== 'traveler' ? roleLabel[user.role] : 'Workspace'}</span><span className="hidden text-slate-500 sm:inline">/</span><span className="font-semibold">{current?.label ?? 'roam.'}</span></div>
        <div className="flex items-center gap-3 md:gap-5">
          {loading ? <span className="h-10 w-28 animate-pulse rounded-xl bg-slate-100" /> : !user
            ? <div className="flex items-center gap-2"><Link className={`${button} flex items-center text-slate-700 hover:bg-slate-100`} href={`/login?next=${encodeURIComponent(path)}`}>Sign in</Link><Link className={`${blueButton} flex items-center`} href="/register">Create account</Link></div>
            : <>
              <div className="relative"><button onClick={openBell} aria-label={`Notifications, ${unread} unread`} aria-expanded={bell} className={`${button} relative px-3 text-slate-600 hover:bg-slate-100`}><Icon name="bell" />{unread > 0 && <span className="absolute top-1.5 right-1.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}</button>
                {bell && <div className="absolute right-0 z-30 mt-2 w-90 max-w-[90vw] rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"><div className="flex items-center justify-between px-3 py-2"><p className="font-bold">Notifications</p>{unread > 0 && <button className="cursor-pointer text-xs font-semibold text-blue-600" onClick={markAll}>Mark all read</button>}</div>
                  {items === null ? <p className="p-3 text-slate-500">Loading…</p> : items.length === 0 ? <p className="p-3 text-slate-500">You’re all caught up.</p> : items.map((n) => <div key={n._id} className="rounded-xl p-3 hover:bg-slate-50"><p className="font-semibold">{n.title}{!n.isRead && <span className="ml-2 inline-block h-1.5 w-1.5 rounded-full bg-blue-600 align-middle" />}</p><p className="text-xs text-slate-600">{n.message}</p><p className="mt-1 text-xs text-slate-400">{dateTime(n.createdAt)}</p></div>)}
                  <Link href="/notifications" className={`${button} flex w-full items-center justify-center text-blue-700 hover:bg-blue-50`}>See all notifications</Link></div>}
              </div>
              <span className="h-8 w-px bg-slate-200" />
              <div className="relative"><button onClick={() => { setMenu((m) => !m); setBell(false); }} aria-expanded={menu} aria-label="Account menu" className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl focus-visible:ring-2 focus-visible:ring-blue-600"><span className="flex h-10 w-10 items-center justify-center rounded-full border-3 border-white bg-[#efd9ca] font-semibold text-amber-950 ring-1 ring-slate-200">{initials(name)}</span><span className="hidden font-semibold md:block">{user.firstName} {user.lastName[0]}.</span><Icon name="chevron" className="h-3 w-3 rotate-90" /></button>
                {menu && <div className="absolute right-0 z-30 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"><Link href="/profile" className={`${button} flex w-full items-center gap-3 px-3 font-medium text-slate-700 hover:bg-slate-100`}><Icon name="user" className="h-4 w-4" />Profile & security</Link><Link href="/notifications" className={`${button} flex w-full items-center gap-3 px-3 font-medium text-slate-700 hover:bg-slate-100`}><Icon name="bell" className="h-4 w-4" />Notifications</Link><button onClick={logout} className={`${button} flex w-full items-center gap-3 px-3 text-left font-medium text-rose-700 hover:bg-rose-50`}><Icon name="logout" className="h-4 w-4" />Sign out</button></div>}
              </div>
            </>}
        </div>
      </header>
      <main id="main" className="mx-auto max-w-400 px-5 py-7 md:px-9 md:py-8" onClick={() => { setBell(false); setMenu(false); }}>
        {children}
        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 text-xs text-slate-600"><p>Made for the journey, not just the destination.</p><p className="flex items-center gap-1.5"><Icon name="shield" className="h-3.5 w-3.5" />Roam · Your world, a little closer.</p></footer>
      </main>
    </div>
    {help && <Modal title="Good journeys start with good answers." onClose={() => setHelp(false)}><div className="space-y-4">{[['How do I book a flight?', 'Search from Discover or Flights, pick a fare and cabin, add passengers and baggage, accept the airline’s policies and pay securely with Stripe. Seats are held for 10 minutes while you pay.'], ['Can I cancel?', 'Open My trips and the booking. You’ll see exactly how much you get back under the provider’s cancellation tiers before you confirm.'], ['How do budgets convert currencies?', 'Itinerary budgets are converted into your preferred currency with daily exchange rates. Change it under Profile.']].map(([q, a]) => <details key={q} className="rounded-xl border border-slate-200 p-4"><summary className="min-h-8 cursor-pointer font-semibold">{q}</summary><p className="mt-2 leading-relaxed text-slate-600">{a}</p></details>)}</div></Modal>}
  </div>;
}
