'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { get, post } from '@/lib/api';
import { Icon } from './ui';

export type Role = 'traveler' | 'admin' | 'airline_moderator' | 'hotel_moderator';
export type Me = { id: string; firstName: string; lastName: string; email: string; role: Role; status: string; assignedProviderId: string | null; mustChangePassword: boolean };

export const roleHome: Record<Role, string> = { traveler: '/', airline_moderator: '/airline', hotel_moderator: '/hotel-admin', admin: '/admin' };

type AuthCtx = { user: Me | null; loading: boolean; reload: () => Promise<Me | null>; logout: () => Promise<void> };
const Auth = createContext<AuthCtx | null>(null);
export const useAuth = () => {
  const c = useContext(Auth);
  if (!c) throw new Error('AuthProvider missing');
  return c;
};

type ToastCtx = (message: string, tone?: 'ok' | 'error') => void;
const Toast = createContext<ToastCtx>(() => {});
export const useToast = () => useContext(Toast);

export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ message: string; tone: 'ok' | 'error' } | null>(null);

  // ACC-19: the frontend learns who is signed in only through /auth/me.
  const reload = useCallback(async () => {
    try {
      const me = await get<Me>('/auth/me');
      setUser(me);
      return me;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const logout = useCallback(async () => {
    await post('/auth/logout').catch(() => undefined);
    setUser(null);
    router.push('/login');
    router.refresh();
  }, [router]);

  // ACC-06: sign out after 30 minutes without any interaction.
  useEffect(() => {
    if (!user) return;
    let last = Date.now();
    const touch = () => { last = Date.now(); };
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const t = setInterval(async () => {
      if (Date.now() - last < 30 * 60 * 1000) return;
      clearInterval(t);
      await post('/auth/logout').catch(() => undefined);
      setUser(null);
      router.push('/login?expired=1');
    }, 30 * 1000);
    return () => { clearInterval(t); events.forEach((e) => window.removeEventListener(e, touch)); };
  }, [user, router]);

  const notify = useCallback<ToastCtx>((message, tone = 'ok') => setToast({ message, tone }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  return <Auth.Provider value={{ user, loading, reload, logout }}>
    <Toast.Provider value={notify}>
      {children}
      {toast && <div role="status" aria-live="polite" className={`fixed right-5 bottom-5 z-[60] flex max-w-sm items-start gap-3 rounded-2xl p-5 text-sm leading-relaxed text-white shadow-xl ${toast.tone === 'error' ? 'bg-rose-700' : 'bg-slate-900'}`}><Icon name={toast.tone === 'error' ? 'alert' : 'check'} className="mt-0.5 h-5 w-5 text-blue-200" />{toast.message}<button onClick={() => setToast(null)} aria-label="Dismiss notification" className="-mt-2 -mr-2 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg"><Icon name="close" className="h-4 w-4" /></button></div>}
    </Toast.Provider>
  </Auth.Provider>;
}
