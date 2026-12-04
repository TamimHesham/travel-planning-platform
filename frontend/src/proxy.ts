import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Optimistic route protection only (UX). Every API call is still authorised by
// the backend, which is the real security boundary (GEN-13).
const traveler = ['/trips', '/itineraries', '/flights/book', '/checkout', '/blog/write', '/blog/mine'];
const signedIn = ['/profile', '/notifications']; // every role has a profile and notifications
const byRole: Record<string, string> = { '/admin': 'admin', '/airline': 'airline_moderator', '/hotel-admin': 'hotel_moderator' };

function roleOf(token: string | undefined) {
  if (!token) return null;
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.exp && payload.exp * 1000 < Date.now()) return null;
    return payload.role as string;
  } catch {
    return null;
  }
}

export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const role = roleOf(req.cookies.get('access_token')?.value);
  const needsRole = Object.entries(byRole).find(([p]) => path === p || path.startsWith(p + '/'))?.[1];
  const under = (list: string[]) => list.some((p) => path === p || path.startsWith(p + '/'));
  const travelerOnly = under(traveler) || /^\/blog\/[^/]+\/edit/.test(path);
  const needsLogin = needsRole || travelerOnly || under(signedIn);
  if (!needsLogin) return NextResponse.next();
  if (!role) {
    // ACC-10: send the guest to sign in, then back to what they were doing.
    const url = new URL('/login', req.url);
    url.searchParams.set('next', path + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  if (travelerOnly && role !== 'traveler') return NextResponse.redirect(new URL('/forbidden', req.url));
  if (needsRole && role !== needsRole) return NextResponse.redirect(new URL('/forbidden', req.url));
  return NextResponse.next();
}

export const config = { matcher: ['/((?!api|_next|images|favicon.ico).*)'] };
