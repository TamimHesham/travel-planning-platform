import { addDays, todayIso } from './format';
import type { SP } from './flightQuery';

export function readHotelQuery(sp: SP) {
  const checkIn = sp.checkIn && sp.checkIn >= todayIso() ? sp.checkIn : addDays(todayIso(), 14);
  const checkOut = sp.checkOut && sp.checkOut > checkIn ? sp.checkOut : addDays(checkIn, 3);
  const guests = Math.min(16, Math.max(1, Number(sp.guests) || 2));
  const rooms = Math.min(8, Math.max(1, Number(sp.rooms) || 1));
  return { city: sp.city ?? 'Dubai', checkIn, checkOut, guests, rooms };
}
export const nightsBetween = (a: string, b: string) => Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 864e5));
export const stayParams = (q: { checkIn: string; checkOut: string; guests: number; rooms: number }) => new URLSearchParams({ checkIn: q.checkIn, checkOut: q.checkOut, guests: String(q.guests), rooms: String(q.rooms) });
