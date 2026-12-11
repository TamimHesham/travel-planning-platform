'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icon, Badge, Modal, Skeleton, ErrorState } from '@/components/ui';
import { statusTone, card, blueButton, ghostButton, dangerButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, post, ApiError } from '@/lib/api';
import { money, day, dateTime, titleCase, cabinLabel } from '@/lib/format';
import { SegmentTimes } from '@/components/SegmentTimes';
import type { Booking } from '../../../checkout/[type]/[id]/Checkout';
import { ReviewBox } from './ReviewBox';

type Full = Booking & { refundStatus: string | null; refundAmount: number; cancelledAt: string | null; paymentId: string | null; createdAt: string; roomAllocations?: { roomId: string; adults: number; childAges: number[] }[]; checkInOutSnapshot?: { checkInTime: string; checkOutTime: string } };
type Quote = { eligible: boolean; refundPercentage: number; refundAmount: number; currency: string; daysBeforeDeparture?: number; daysBeforeCheckIn?: number; reason?: string };
type Refund = { amount: number; percentage: number; status: string; currency: string; createdAt: string };

export function TripDetail({ type, id }: { type: 'flight' | 'hotel'; id: string }) {
  const toast = useToast();
  const base = type === 'flight' ? '/flight-bookings' : '/hotel-bookings';
  const [b, setB] = useState<Full | null>(null);
  const [refund, setRefund] = useState<Refund | null>(null);
  const [error, setError] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setError('');
    try {
      const x = await get<Full>(`${base}/${id}`); setB(x);
      setRefund(await get<Refund>(`/refunds/booking/${type}/${id}`).catch(() => null));
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not load this booking.'); }
  }, [base, id, type]);
  useEffect(() => { load(); }, [load]);

  async function openCancel() {
    setBusy(true);
    try { setQuote(await get<Quote>(`${base}/${id}/cancellation-quote`)); } catch (e) { toast(e instanceof ApiError ? e.message : 'Could not get a refund quote.', 'error'); }
    setBusy(false);
  }
  async function cancel() {
    setBusy(true);
    try { await post(`${base}/${id}/cancel`); toast('Booking cancelled.'); setQuote(null); await load(); } catch (e) { toast(e instanceof ApiError ? e.message : 'Could not cancel.', 'error'); }
    setBusy(false);
  }
  async function ticket() {
    const res = await fetch(`/api/flight-bookings/${id}/e-ticket`, { credentials: 'include' });
    if (!res.ok) return toast('Could not download the e-ticket.', 'error');
    const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = `e-ticket-${b?.bookingReference}.pdf`; a.click(); URL.revokeObjectURL(url);
  }

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!b) return <Skeleton rows={3} />;
  const active = b.status === 'confirmed';
  return <>
    <Link href={`/trips?kind=${type === 'flight' ? 'flights' : 'hotels'}`} className="mb-4 flex min-h-11 w-fit items-center gap-2 font-semibold text-blue-600"><Icon name="arrow" className="h-4 w-4 rotate-180" />My trips</Link>
    <div className="mb-7 flex flex-wrap items-center justify-between gap-4"><div><p className="mb-1.5 text-sm text-slate-600">Booking {b.bookingReference} · made {day(b.createdAt)}</p><h1 className="flex flex-wrap items-center gap-3 text-3xl font-bold tracking-[-1px]">{type === 'flight' ? b.segments?.map((s) => s.flightNumber).join(' + ') : b.hotelName}<Badge tone={statusTone(b.status)}>{titleCase(b.status)}</Badge></h1></div>
      <div className="flex flex-wrap gap-3">{type === 'flight' && ['confirmed', 'completed'].includes(b.status) && <button className={`${ghostButton} flex items-center gap-2`} onClick={ticket}><Icon name="download" className="h-4 w-4" />E-ticket (PDF)</button>}{b.status === 'pending_payment' && <Link className={`${blueButton} flex items-center`} href={`/checkout/${type}/${id}`}>Finish payment</Link>}{active && <button disabled={busy} className={`${ghostButton} text-rose-600`} onClick={openCancel}>Cancel booking</button>}</div></div>
    <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
      <section className="space-y-5">
        <div className={`${card} p-6`}>{type === 'flight' ? <>
          <h2 className="font-bold">Flights</h2>{b.segments?.map((s, i) => <div key={i} className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4"><div><p className="font-semibold">{i ? 'Return' : 'Outbound'} · {s.flightNumber}</p><p className="text-sm text-slate-600">{cabinLabel[s.cabinCategory]} · <SegmentTimes flightId={s.flightId} /></p></div><span className="text-sm text-slate-600">{money(s.pricePerSeat)} / seat</span></div>)}
          <h2 className="mt-6 font-bold">Passengers</h2><ul className="mt-2 divide-y divide-slate-100">{b.passengers?.map((p, i) => <li key={i} className="flex flex-wrap justify-between gap-2 py-3"><span className="font-medium">{p.firstName} {p.lastName} <span className="font-normal text-slate-500">· {titleCase(p.passengerType)}</span></span><span className="text-sm text-slate-600">{p.passportNumber}{p.extraBags ? ` · +${p.extraBags} bag${p.extraBags > 1 ? 's' : ''}` : ''}</span></li>)}</ul>
        </> : <>
          <h2 className="font-bold">Your stay</h2><p className="mt-3 text-slate-600">{day(b.checkIn)} → {day(b.checkOut)} · {b.nights} night{b.nights === 1 ? '' : 's'} · {b.guests} guest{b.guests === 1 ? '' : 's'}</p>{b.checkInOutSnapshot && <p className="mt-1 text-sm text-slate-500">Check-in from {b.checkInOutSnapshot.checkInTime} · check-out until {b.checkInOutSnapshot.checkOutTime}</p>}
          <ul className="mt-4 space-y-2">{b.priceSnapshots?.map((r, i) => <li key={i} className="flex justify-between rounded-xl bg-slate-50 p-4"><span>Room {r.roomName}{b.roomAllocations?.[i] ? ` · ${b.roomAllocations[i].adults} adult${b.roomAllocations[i].adults > 1 ? 's' : ''}${b.roomAllocations[i].childAges.length ? `, ${b.roomAllocations[i].childAges.length} child${b.roomAllocations[i].childAges.length > 1 ? 'ren' : ''}` : ''}` : ''}</span><span>{money(r.subtotal)}</span></li>)}</ul>
          {b.hotelId && <Link className="mt-4 inline-flex items-center gap-1 font-semibold text-blue-600" href={`/hotels/${b.hotelId}`}>View hotel<Icon name="arrow" className="h-4 w-4" /></Link>}
        </>}</div>
        {type === 'hotel' && b.status === 'completed' && <ReviewBox booking={b} />}
      </section>
      <aside className="space-y-5">
        <div className={`${card} p-6`}><h2 className="font-bold">Payment</h2><div className="mt-3 flex items-end justify-between"><span className="text-slate-600">Total paid</span><strong className="text-2xl">{money(b.totalPrice, b.currency)}</strong></div>{b.status === 'pending_payment' && <p className="mt-2 text-sm text-amber-700">Awaiting payment — hold ends {dateTime(b.holdExpiresAt)}.</p>}</div>
        {(b.status === 'cancelled' || refund) && <div className={`${card} p-6`}><h2 className="font-bold">Cancellation & refund</h2>{b.cancelledAt && <p className="mt-2 text-sm text-slate-600">Cancelled {dateTime(b.cancelledAt)}</p>}
          {refund ? <div className="mt-3 rounded-xl bg-violet-50 p-4 text-violet-900"><p className="flex justify-between font-semibold"><span>Refund ({refund.percentage}%)</span><span>{money(refund.amount, refund.currency)}</span></p><p className="mt-1 text-sm">Status: <strong>{titleCase(refund.status)}</strong> · requested {dateTime(refund.createdAt)}</p><p className="mt-1 text-xs">Refunds go back to the original card and can take 5–10 business days to appear.</p></div>
            : <p className="mt-3 text-sm text-slate-600">{b.refundAmount ? `Refund of ${money(b.refundAmount)} — ${titleCase(b.refundStatus ?? 'pending')}` : 'No refund applies to this cancellation.'}</p>}</div>}
      </aside>
    </div>
    {quote && <Modal title="Cancel this booking?" onClose={() => setQuote(null)}>
      {quote.eligible ? <div className="rounded-2xl bg-slate-50 p-5"><p className="text-slate-600">You’re {quote.daysBeforeDeparture ?? quote.daysBeforeCheckIn} day{(quote.daysBeforeDeparture ?? quote.daysBeforeCheckIn) === 1 ? '' : 's'} before {type === 'flight' ? 'departure' : 'check-in'}, so the policy gives you:</p><p className="mt-3 text-3xl font-bold">{money(quote.refundAmount, quote.currency)}</p><p className="text-sm text-slate-500">{quote.refundPercentage}% refund of {money(b.totalPrice, b.currency)}</p></div>
        : <p className="rounded-2xl bg-amber-50 p-5 text-amber-900">{quote.reason ?? 'This booking can’t be cancelled any more.'}</p>}
      <p className="mt-4 flex items-start gap-2 text-sm text-rose-700"><Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />This can’t be undone. {type === 'flight' && (b.segments?.length ?? 0) > 1 ? 'Both flights of your round trip will be cancelled.' : ''}</p>
      <div className="mt-6 flex gap-3"><button className={ghostButton} onClick={() => setQuote(null)}>Keep booking</button>{quote.eligible && <button disabled={busy} className={`${dangerButton} flex-1`} onClick={cancel}>{busy ? 'Cancelling…' : 'Cancel booking'}</button>}</div>
    </Modal>}
  </>;
}
