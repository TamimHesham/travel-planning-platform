import type { FlightQuery } from '@/components/search/TripSearch';
import { addDays, todayIso } from './format';

export type SP = Record<string, string | undefined>;
const int = (v: string | undefined, d: number) => (v && /^\d+$/.test(v) ? Number(v) : d);

export function readQuery(sp: SP): FlightQuery {
  const depart = sp.depart && sp.depart >= todayIso() ? sp.depart : addDays(todayIso(), 14);
  const trip = sp.trip === 'one_way' ? 'one_way' : sp.trip === 'round_trip' || sp.ret ? 'round_trip' : 'one_way';
  return { from: (sp.from ?? 'CAI').toUpperCase(), to: (sp.to ?? 'DXB').toUpperCase(), depart, ret: sp.ret && sp.ret >= depart ? sp.ret : addDays(depart, 7), trip, adults: Math.max(1, int(sp.adults, 1)), children: int(sp.children, 0), infants: int(sp.infants, 0), cabin: sp.cabin ?? '' };
}
export const paxText = (q: { adults: number; children: number; infants: number }) => [q.adults && `${q.adults} adult${q.adults > 1 ? 's' : ''}`, q.children && `${q.children} child${q.children > 1 ? 'ren' : ''}`, q.infants && `${q.infants} infant${q.infants > 1 ? 's' : ''}`].filter(Boolean).join(', ');
export const paxParams = (q: { adults: number; children: number; infants: number; cabin?: string }) => new URLSearchParams({ adults: String(q.adults), children: String(q.children), infants: String(q.infants), ...(q.cabin ? { cabin: q.cabin } : {}) });
export function paxFrom(sp: SP) {
  const adults = Math.max(1, int(sp.adults, 1)), children = int(sp.children, 0), infants = Math.min(int(sp.infants, 0), adults);
  return { adults, children, infants, cabin: sp.cabin ?? '' };
}
