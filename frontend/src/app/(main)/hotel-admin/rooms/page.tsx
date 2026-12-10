'use client';
import { useState } from 'react';
import { Icon, PageTitle, Table, Badge, Skeleton, ErrorState, Modal, Field, Confirm } from '@/components/ui';
import { input, blueButton, ghostButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { post, patch, del, ApiError } from '@/lib/api';
import { money, titleCase } from '@/lib/format';
import { useHotel, type ModHotel } from '../useHotel';

const TYPES = ['single', 'double', 'twin', 'suite', 'family', 'other'];
type Form = { id?: string; roomNumber: string; roomType: string; description: string; bedCount: string; capacity: string; pricePerNight: string; amenities: string };

export default function Rooms() {
  const { hotel, error, reload } = useHotel();
  const toast = useToast();
  const [f, setF] = useState<Form | null>(null);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState<{ room: ModHotel['rooms'][number]; permanent: boolean } | null>(null);
  if (error) return <ErrorState message={error} onRetry={() => location.reload()} />;
  if (!hotel) return <Skeleton rows={3} />;
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!f) return; setErr('');
    if (!f.roomNumber.trim()) return setErr('Enter a room number.');
    if (hotel!.rooms.some((r) => r.roomNumber === f.roomNumber.trim() && r._id !== f.id)) return setErr('Another room already uses this number.');
    if (!(Number(f.capacity) >= 1) || !(Number(f.bedCount) >= 1)) return setErr('Beds and max guests must be at least 1.');
    if (!(Number(f.pricePerNight) > 0)) return setErr('Price per night must be more than 0.');
    const body = { roomNumber: f.roomNumber.trim(), roomType: f.roomType, description: f.description.trim() || `${titleCase(f.roomType)} room`, bedCount: Number(f.bedCount), capacity: Number(f.capacity), pricePerNight: Number(f.pricePerNight), currency: 'EGP', amenities: f.amenities.split(',').map((a) => a.trim()).filter(Boolean) };
    try { if (f.id) await patch(`/hotels/${hotel!._id}/rooms/${f.id}`, body); else await post(`/hotels/${hotel!._id}/rooms`, body); toast(f.id ? 'Room updated.' : 'Room added. Open dates for it under Availability.'); setF(null); reload(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save the room.'); }
  }
  return <>
    <PageTitle eyebrow={hotel.name} title="Rooms" aside={<button className={`${blueButton} flex items-center gap-2`} onClick={() => { setErr(''); setF({ roomNumber: '', roomType: 'double', description: '', bedCount: '1', capacity: '2', pricePerNight: '', amenities: '' }); }}><Icon name="plus" className="h-4 w-4" />Add room</button>} />
    <Table head={['Room', 'Type', 'Beds', 'Max guests', 'Price / night', 'Amenities', '']} empty="No rooms yet — add your first room." rows={hotel.rooms.map((r) => [<span key="n" className="font-bold">#{r.roomNumber}</span>, titleCase(r.roomType), String(r.bedCount), String(r.capacity), money(r.pricePerNight), <span key="a" className="text-sm text-slate-600">{r.amenities.join(', ') || '—'}</span>,
      <div key="x" className="flex justify-end gap-2"><button className={`${ghostButton} min-h-9 px-3 text-sm`} onClick={() => { setErr(''); setF({ id: r._id, roomNumber: r.roomNumber, roomType: r.roomType, description: r.description, bedCount: String(r.bedCount), capacity: String(r.capacity), pricePerNight: String(r.pricePerNight), amenities: r.amenities.join(', ') }); }}>Edit</button><button className={`${ghostButton} min-h-9 px-3 text-sm text-amber-700`} onClick={() => setConfirm({ room: r, permanent: false })}>Deactivate</button><button aria-label={`Delete room ${r.roomNumber}`} className={`${ghostButton} min-h-9 px-3 text-rose-600`} onClick={() => setConfirm({ room: r, permanent: true })}><Icon name="trash" className="h-4 w-4" /></button></div>])} />
    <p className="mt-3 text-sm text-slate-500"><Badge tone="slate">Tip</Badge> Deactivated rooms stop appearing in search but keep their booking history. Rooms can only be deleted permanently if they were never reserved.</p>
    {f && <Modal title={f.id ? `Edit room #${f.roomNumber}` : 'Add a room'} onClose={() => setF(null)}><form onSubmit={save} className="space-y-4">
      <div className="grid grid-cols-2 gap-3"><Field label="Room number"><input className={input} value={f.roomNumber} onChange={(e) => setF({ ...f, roomNumber: e.target.value })} /></Field><Field label="Type"><select className={input} value={f.roomType} onChange={(e) => setF({ ...f, roomType: e.target.value })}>{TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</select></Field></div>
      <Field label="Description"><input className={input} maxLength={300} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      <div className="grid grid-cols-3 gap-3"><Field label="Beds"><input type="number" min={1} className={input} value={f.bedCount} onChange={(e) => setF({ ...f, bedCount: e.target.value })} /></Field><Field label="Max guests"><input type="number" min={1} className={input} value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} /></Field><Field label="Price / night (EGP)"><input type="number" min={1} className={input} value={f.pricePerNight} onChange={(e) => setF({ ...f, pricePerNight: e.target.value })} /></Field></div>
      <Field label="Amenities" hint="Comma separated, e.g. Sea view, Balcony"><input className={input} value={f.amenities} onChange={(e) => setF({ ...f, amenities: e.target.value })} /></Field>
      {err && <p role="alert" className="text-sm text-rose-600">{err}</p>}
      <div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setF(null)}>Cancel</button><button className={`${blueButton} flex-1`}>Save room</button></div></form></Modal>}
    {confirm && <Confirm title={confirm.permanent ? `Delete room #${confirm.room.roomNumber}?` : `Deactivate room #${confirm.room.roomNumber}?`} body={confirm.permanent ? 'The room is removed for good. This only works if it was never reserved.' : 'The room stops appearing in search. Existing reservations are kept.'} action={confirm.permanent ? 'Delete room' : 'Deactivate room'} onCancel={() => setConfirm(null)} onConfirm={async () => { const c = confirm; setConfirm(null); try { await del(`/hotels/${hotel._id}/rooms/${c.room._id}${c.permanent ? '/permanent' : ''}`); toast(c.permanent ? 'Room deleted.' : 'Room deactivated.'); reload(); } catch (x) { toast(x instanceof ApiError ? x.message : 'Could not update the room.', 'error'); } }} />}
  </>;
}
