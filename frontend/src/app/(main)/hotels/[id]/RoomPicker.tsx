'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, Badge } from '@/components/ui';
import { card, blueButton, input } from '@/components/styles';
import { useAuth } from '@/components/providers';
import { post, ApiError } from '@/lib/api';
import { money, titleCase } from '@/lib/format';

export type Room = { _id: string; roomNumber: string; roomType: string; description: string; bedCount: number; capacity: number; pricePerNight: number; amenities: string[]; totalStayPrice?: number };
type Alloc = { adults: number; childAges: number[] };

export function RoomPicker({ hotelId, rooms, checkIn, checkOut, nights, wantRooms, guests }: { hotelId: string; rooms: Room[]; checkIn: string; checkOut: string; nights: number; wantRooms: number; guests: number }) {
  const router = useRouter();
  const { user } = useAuth();
  const [picked, setPicked] = useState<Record<string, Alloc>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ids = Object.keys(picked);
  const total = rooms.filter((r) => picked[r._id]).reduce((s, r) => s + (r.totalStayPrice ?? r.pricePerNight * nights), 0);
  const people = ids.reduce((s, id) => s + picked[id].adults + picked[id].childAges.length, 0);
  const toggle = (r: Room) => setPicked((o) => { const n = { ...o }; if (n[r._id]) delete n[r._id]; else n[r._id] = { adults: Math.min(r.capacity, Math.max(1, guests - people)), childAges: [] }; return n; });
  const set = (id: string, a: Partial<Alloc>) => setPicked((o) => ({ ...o, [id]: { ...o[id], ...a } }));
  const here = `/hotels/${hotelId}?checkIn=${checkIn}&checkOut=${checkOut}&guests=${guests}&rooms=${wantRooms}`;

  async function reserve() {
    setError('');
    if (!ids.length) return setError('Choose at least one room.');
    setBusy(true);
    try {
      const b = await post<{ _id: string }>('/hotel-bookings', { hotelId, checkIn, checkOut, roomAllocations: ids.map((roomId) => ({ roomId, adults: picked[roomId].adults, childAges: picked[roomId].childAges })) });
      router.push(`/checkout/hotel/${b._id}`);
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not hold these rooms.'); setBusy(false); }
  }

  return <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
    <section className="space-y-4">{rooms.length ? rooms.map((r) => { const a = picked[r._id]; const occ = a ? a.adults + a.childAges.length : 0;
      return <article key={r._id} className={`${card} p-5 ${a ? 'ring-2 ring-blue-600' : ''}`}>
        <div className="flex flex-wrap items-start justify-between gap-4"><div><h3 className="text-lg font-bold">{titleCase(r.roomType)} room <span className="font-normal text-slate-500">· #{r.roomNumber}</span></h3><p className="mt-1 text-slate-600">{r.description}</p><div className="mt-3 flex flex-wrap gap-2"><Badge tone="slate"><Icon name="users" className="h-3.5 w-3.5" />Up to {r.capacity}</Badge><Badge tone="slate"><Icon name="bed" className="h-3.5 w-3.5" />{r.bedCount} bed{r.bedCount > 1 ? 's' : ''}</Badge>{r.amenities.map((x) => <Badge key={x} tone="slate">{x}</Badge>)}</div></div>
          <div className="text-right"><p><strong className="text-xl">{money(r.pricePerNight)}</strong><span className="text-xs text-slate-500"> / night</span></p><p className="text-xs text-slate-500">{money(r.totalStayPrice ?? r.pricePerNight * nights)} for {nights} night{nights > 1 ? 's' : ''}</p><button aria-pressed={!!a} onClick={() => toggle(r)} className={`mt-3 min-h-10 cursor-pointer rounded-xl px-4 font-semibold ${a ? 'bg-blue-600 text-white' : 'border border-blue-200 text-blue-700 hover:bg-blue-50'}`}>{a ? 'Selected ✓' : 'Select room'}</button></div></div>
        {a && <div className="mt-4 grid gap-4 rounded-xl bg-slate-50 p-4 md:grid-cols-2"><label className="font-medium">Adults<select className={`${input} mt-2`} value={a.adults} onChange={(e) => set(r._id, { adults: Number(e.target.value) })}>{Array.from({ length: r.capacity }, (_, i) => i + 1).map((n) => <option key={n} value={n} disabled={n + a.childAges.length > r.capacity}>{n}</option>)}</select></label>
          <div><p className="font-medium">Children <span className="font-normal text-slate-500">(age 0–17)</span></p><div className="mt-2 flex flex-wrap items-center gap-2">{a.childAges.map((age, k) => <select key={k} aria-label={`Child ${k + 1} age`} className="min-h-11 rounded-xl border border-slate-300 bg-white px-2" value={age} onChange={(e) => set(r._id, { childAges: a.childAges.map((x, j) => (j === k ? Number(e.target.value) : x)) })}>{Array.from({ length: 18 }, (_, i) => <option key={i} value={i}>{i} yr</option>)}</select>)}
            <button type="button" disabled={occ >= r.capacity} onClick={() => set(r._id, { childAges: [...a.childAges, 8] })} className="min-h-11 cursor-pointer rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold disabled:opacity-40">+ Child</button>{a.childAges.length > 0 && <button type="button" onClick={() => set(r._id, { childAges: a.childAges.slice(0, -1) })} className="min-h-11 cursor-pointer rounded-xl px-2 text-sm font-semibold text-slate-500">Remove</button>}</div></div>
          <p className="text-xs text-slate-500 md:col-span-2">{occ} of {r.capacity} guests in this room.</p></div>}
      </article>; }) : <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-600">No rooms are free for these dates. Try other dates.</div>}</section>
    <aside className={`${card} h-fit p-6 xl:sticky xl:top-24`}><h2 className="font-bold">Your stay</h2><p className="mt-2 text-slate-600">{nights} night{nights > 1 ? 's' : ''} · {ids.length} room{ids.length === 1 ? '' : 's'} · {people} guest{people === 1 ? '' : 's'}</p>{wantRooms > 1 && ids.length !== wantRooms && <p className="mt-2 text-xs text-amber-700">You searched for {wantRooms} rooms.</p>}
      <div className="mt-4 flex items-end justify-between border-t border-slate-100 pt-4"><span className="text-slate-600">Total</span><strong className="text-3xl">{money(total)}</strong></div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-800">{error}</p>}
      {user?.role === 'traveler' ? <button disabled={busy || !ids.length} onClick={reserve} className={`${blueButton} mt-5 flex w-full items-center justify-center gap-2 disabled:opacity-50`}><Icon name="lock" className="h-4 w-4" />{busy ? 'Holding rooms…' : 'Hold rooms & continue'}</button>
        : user ? <p className="mt-5 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Only traveller accounts can book hotels.</p>
        : <Link href={`/login?next=${encodeURIComponent(here)}`} className={`${blueButton} mt-5 flex w-full items-center justify-center`}>Sign in to book</Link>}
      <p className="mt-3 flex items-center gap-2 text-xs text-slate-500"><Icon name="clock" className="h-3.5 w-3.5" />Rooms are held for 10 minutes while you pay.</p></aside>
  </div>;
}
