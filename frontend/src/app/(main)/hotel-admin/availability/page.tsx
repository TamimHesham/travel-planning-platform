'use client';
import { useCallback, useEffect, useState } from 'react';
import { PageTitle, Table, Badge, Skeleton, ErrorState, Modal, Field } from '@/components/ui';
import { statusTone, card, input, blueButton, ghostButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, post, api, ApiError } from '@/lib/api';
import { titleCase, todayIso, addDays, day } from '@/lib/format';
import { useHotel } from '../useHotel';

type Status = { rooms: { roomId: string; roomNumber: string; status: string; bookingReferences?: string[]; reason?: string }[] };
type Action = { kind: 'open' | 'block' | 'unblock'; roomId: string; roomNumber: string; start: string; end: string; reason: string };

export default function Availability() {
  const { hotel, error } = useHotel();
  const toast = useToast();
  const [range, setRange] = useState({ from: todayIso(), to: addDays(todayIso(), 7) });
  const [status, setStatus] = useState<Status | null>(null);
  const [act, setAct] = useState<Action | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => { if (!hotel) return; setStatus(null); get<Status>(`/hotels/${hotel._id}/rooms/status`, { checkIn: range.from, checkOut: range.to }).then(setStatus).catch((e) => toast(e instanceof ApiError ? e.message : 'Could not load room status.', 'error')); }, [hotel, range, toast]);
  useEffect(() => { load(); }, [load]);
  if (error) return <ErrorState message={error} onRetry={() => location.reload()} />;
  if (!hotel) return <Skeleton rows={3} />;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!act) return; setErr('');
    if (!act.start || !act.end || act.end <= act.start) return setErr('The end date must be after the start date.');
    try {
      if (act.kind === 'open') await post(`/hotels/${hotel!._id}/rooms/${act.roomId}/bookable-periods`, { periods: [{ startDate: act.start, endDate: act.end }] });
      else if (act.kind === 'block') { if (!act.reason.trim()) return setErr('Give a reason (e.g. maintenance).'); await post(`/hotels/${hotel!._id}/rooms/${act.roomId}/blocked-periods`, { startDate: act.start, endDate: act.end, reason: act.reason.trim() }); }
      else await api(`/hotels/${hotel!._id}/rooms/${act.roomId}/blocked-periods`, { method: 'DELETE', query: { startDate: act.start, endDate: act.end } });
      toast(act.kind === 'open' ? 'Dates opened for booking.' : act.kind === 'block' ? 'Room blocked for those dates.' : 'Block removed.'); setAct(null); load();
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not update availability.'); }
  }
  const open = (kind: Action['kind'], r: { roomId: string; roomNumber: string }) => { setErr(''); setAct({ kind, ...r, start: range.from, end: range.to, reason: '' }); };
  return <>
    <PageTitle eyebrow={hotel.name} title="Availability" />
    <div className={`${card} mb-5 flex flex-wrap items-end gap-4 p-4`}><Field label="From"><input type="date" className={input} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field><Field label="To"><input type="date" className={input} min={addDays(range.from, 1)} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field><p className="pb-3 text-sm text-slate-500">Status of each room for {day(range.from)} → {day(range.to)}</p></div>
    {!status ? <Skeleton rows={3} /> : <Table head={['Room', 'Status', 'Bookings', '']} empty="No rooms yet." rows={status.rooms.map((r) => [<span key="n" className="font-bold">#{r.roomNumber}</span>, <Badge key="s" tone={statusTone(r.status === 'unavailable' ? 'blocked' : r.status)}>{titleCase(r.status)}</Badge>, <span key="b" className="text-sm text-slate-600">{r.bookingReferences?.join(', ') || r.reason || '—'}</span>,
      <div key="x" className="flex justify-end gap-2"><button className={`${ghostButton} min-h-9 px-3 text-sm`} onClick={() => open('open', r)}>Open dates</button><button className={`${ghostButton} min-h-9 px-3 text-sm text-amber-700`} onClick={() => open('block', r)}>Block</button><button className={`${ghostButton} min-h-9 px-3 text-sm`} onClick={() => open('unblock', r)}>Unblock</button></div>])} />}
    <p className="mt-3 text-sm text-slate-500">Rooms are only bookable inside the date ranges you open. Bookable periods can’t overlap. Blocking a room hides it for those dates without touching existing reservations.</p>
    {act && <Modal title={`${act.kind === 'open' ? 'Open dates for' : act.kind === 'block' ? 'Block' : 'Unblock'} room #${act.roomNumber}`} onClose={() => setAct(null)}><form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3"><Field label="Start date"><input type="date" className={input} value={act.start} onChange={(e) => setAct({ ...act, start: e.target.value })} /></Field><Field label="End date"><input type="date" className={input} value={act.end} onChange={(e) => setAct({ ...act, end: e.target.value })} /></Field></div>
      {act.kind === 'block' && <Field label="Reason"><input className={input} maxLength={200} value={act.reason} onChange={(e) => setAct({ ...act, reason: e.target.value })} placeholder="Maintenance" /></Field>}
      {err && <p role="alert" className="text-sm text-rose-600">{err}</p>}
      <div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setAct(null)}>Cancel</button><button className={`${blueButton} flex-1`}>{act.kind === 'open' ? 'Open dates' : act.kind === 'block' ? 'Block room' : 'Remove block'}</button></div></form></Modal>}
  </>;
}
