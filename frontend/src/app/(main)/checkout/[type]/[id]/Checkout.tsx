'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { Icon, Stepper, Skeleton } from '@/components/ui';
import { card, blueButton, ghostButton } from '@/components/styles';
import { get, post, ApiError } from '@/lib/api';
import { money, day, cabinLabel, dateTime, titleCase } from '@/lib/format';
import type { Tier } from '@/lib/types';
import { SegmentTimes } from '@/components/SegmentTimes';

const pk = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '';
const stripePromise = pk.startsWith('pk_') && !pk.includes('replace_me') ? loadStripe(pk) : null;

type Segment = { flightId: string; flightNumber: string; cabinCategory: string; departureAtUtc: string; arrivalAtUtc: string; pricePerSeat: number };
type Passenger = { firstName: string; lastName: string; passengerType: string; extraBags: number; passportNumber: string };
export type Booking = {
  _id: string; bookingReference: string; status: string; totalPrice: number; currency: string; holdExpiresAt: string | null; policiesAcceptedAt: string | null;
  segments?: Segment[]; passengers?: Passenger[];
  hotelId?: string; hotelName?: string; checkIn?: string; checkOut?: string; nights?: number; guests?: number; priceSnapshots?: { roomName: string; pricePerNight: number; nights: number; subtotal: number }[];
};
type Policies = { policies: { segments?: { flightNumber: string; cancellationPolicy: { tiers?: Tier[] } | null; baggage: { freeBaggageAllowanceBags: number; freeBaggageAllowanceKg: number; extraBaggagePrice: number; maxExtraBagsPerPassenger: number } }[]; cancellationPolicy?: { cancellationTiers: Tier[] }; checkInOut?: { checkInTime: string; checkOutTime: string } }; accepted: boolean; acceptedAt: string | null };

function useCountdown(until: string | null) {
  const [left, setLeft] = useState(() => (until ? Math.max(0, Math.floor((new Date(until).getTime() - Date.now()) / 1000)) : 0));
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setLeft(Math.max(0, Math.floor((new Date(until).getTime() - Date.now()) / 1000))), 1000);
    return () => clearInterval(t);
  }, [until]);
  return left;
}

function tierLines(tiers: Tier[], unit: 'departure' | 'check-in') {
  const sorted = [...tiers].sort((a, b) => (b.daysBeforeDeparture ?? b.daysBeforeCheckIn ?? 0) - (a.daysBeforeDeparture ?? a.daysBeforeCheckIn ?? 0));
  if (!sorted.length) return ['No refund if you cancel.'];
  return [...sorted.map((t) => `${t.daysBeforeDeparture ?? t.daysBeforeCheckIn}+ days before ${unit}: ${t.refundPercentage}% refund`), 'Later than that: no refund'];
}

function PayForm({ total, onPaid, expired }: { total: number; onPaid: () => void; expired: boolean }) {
  const stripe = useStripe();
  const elements = useElements();
  const [state, setState] = useState<'idle' | 'processing'>('idle');
  const [error, setError] = useState('');
  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || expired) return;
    setState('processing'); setError('');
    const { error: err, paymentIntent } = await stripe.confirmPayment({ elements, redirect: 'if_required', confirmParams: { return_url: window.location.href } });
    if (err) { setError(err.message ?? 'Your payment didn’t go through.'); setState('idle'); return; }
    if (paymentIntent && ['succeeded', 'processing'].includes(paymentIntent.status)) onPaid();
    else { setError('Your payment didn’t go through. Please try again.'); setState('idle'); }
  }
  return <form onSubmit={pay} className="space-y-5">
    <PaymentElement options={{ layout: 'tabs' }} />
    {error && <div role="alert" className="flex items-start gap-3 rounded-xl bg-rose-50 p-4 text-rose-900"><Icon name="alert" className="mt-0.5 h-5 w-5" /><div><p className="font-semibold">{error}</p><p className="text-sm">Nothing was charged and your booking isn’t confirmed. You can retry until your hold runs out.</p></div></div>}
    <button disabled={!stripe || state === 'processing' || expired} className={`${blueButton} flex w-full items-center justify-center gap-2 disabled:opacity-60`}><Icon name="lock" className="h-4 w-4" />{state === 'processing' ? 'Confirming with Stripe…' : error ? `Retry · ${money(total)}` : `Pay ${money(total)}`}</button>
  </form>;
}

export function Checkout({ type, id }: { type: 'flight' | 'hotel'; id: string }) {
  const [booking, setBooking] = useState<Booking | null>(null);
  const [policies, setPolicies] = useState<Policies | null>(null);
  const [error, setError] = useState('');
  const [agree, setAgree] = useState(false);
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const base = type === 'flight' ? '/flight-bookings' : '/hotel-bookings';

  const load = useCallback(async () => {
    try {
      const [b, p] = await Promise.all([get<Booking>(`${base}/${id}`), get<Policies>(`/bookings/${type}/${id}/policies`)]);
      setBooking(b); setPolicies(p);
      if (p.accepted) setAgree(true);
      return b;
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not load this booking.'); return null; }
  }, [base, id, type]);
  useEffect(() => { load(); }, [load]);

  const left = useCountdown(booking?.status === 'pending_payment' ? booking.holdExpiresAt : null);
  const expired = booking?.status === 'expired' || (booking?.status === 'pending_payment' && !!booking.holdExpiresAt && left === 0);

  // After Stripe accepts the card we wait for the webhook to confirm the booking (the server never trusts the browser).
  useEffect(() => {
    if (!waiting) return;
    let n = 0;
    const t = setInterval(async () => {
      n++;
      const b = await get<Booking>(`${base}/${id}`).catch(() => null);
      if (b && b.status !== 'pending_payment') { setBooking(b); setWaiting(false); }
      else if (n > 45) { setWaiting(false); setError('Payment received, but confirmation is taking longer than usual. Check My trips in a minute.'); }
    }, 2000);
    return () => clearInterval(t);
  }, [waiting, base, id]);

  async function startPayment() {
    setBusy(true); setError('');
    try {
      if (!policies?.accepted) await post(`/bookings/${type}/${id}/accept-policies`);
      const p = await post<{ clientSecret: string }>('/payments', { bookingType: type, bookingId: id });
      setSecret(p.clientSecret);
      setPolicies((o) => (o ? { ...o, accepted: true, acceptedAt: o.acceptedAt ?? new Date().toISOString() } : o));
    } catch (e) { setError(e instanceof ApiError ? e.message : 'Could not start the payment.'); }
    setBusy(false);
  }

  async function downloadTicket() {
    const res = await fetch(`/api/flight-bookings/${id}/e-ticket`, { credentials: 'include' });
    if (!res.ok) return setError('Could not download the e-ticket.');
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a'); a.href = url; a.download = `e-ticket-${booking?.bookingReference}.pdf`; a.click(); URL.revokeObjectURL(url);
  }

  if (error && !booking) return <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900">{error} <Link className="font-semibold underline" href="/trips">My trips</Link></div>;
  if (!booking || !policies) return <Skeleton rows={3} />;

  if (booking.status === 'confirmed') return <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-10 text-center">
    <span className="mx-auto flex h-18 w-18 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><Icon name="check" className="h-9 w-9" /></span>
    <p className="mt-5 text-xs font-semibold tracking-widest text-blue-700">BOOKING {booking.bookingReference}</p>
    <h1 className="mt-2 text-2xl font-bold">{type === 'flight' ? 'Your flight is booked.' : `You’re staying at ${booking.hotelName}.`}</h1>
    <div className="mt-4 space-y-1 text-slate-600">{type === 'flight' ? <p>{booking.segments?.map((s) => s.flightNumber).join(' + ')} · {cabinLabel[booking.segments?.[0]?.cabinCategory ?? ''] ?? ''} · {booking.passengers?.length} passenger{booking.passengers?.length === 1 ? '' : 's'}</p> : <p>{day(booking.checkIn)} → {day(booking.checkOut)} · {booking.nights} night{booking.nights === 1 ? '' : 's'}</p>}<p>Paid {money(booking.totalPrice, booking.currency)}. We’ve sent you a notification.</p></div>
    <div className="mt-7 flex flex-wrap justify-center gap-3">{type === 'flight' && <button className={blueButton} onClick={downloadTicket}><span className="flex items-center gap-2"><Icon name="download" className="h-4 w-4" />Download e-ticket (PDF)</span></button>}<Link className={`${type === 'flight' ? ghostButton : blueButton} flex items-center`} href={`/trips/${type}/${id}`}>View booking</Link><Link className={`${ghostButton} flex items-center`} href="/trips">My trips</Link></div>
  </div>;

  if (expired || booking.status !== 'pending_payment') return <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-10 text-center">
    <span className="mx-auto flex h-18 w-18 items-center justify-center rounded-full bg-amber-100 text-amber-700"><Icon name="clock" className="h-9 w-9" /></span>
    <h1 className="mt-5 text-2xl font-bold">{expired ? 'Your hold has expired.' : `This booking is ${titleCase(booking.status)}.`}</h1>
    <p className="mt-3 text-slate-600">{expired ? `We held your ${type === 'flight' ? 'seats' : 'rooms'} for 10 minutes, but payment wasn’t completed. Nothing was charged.` : 'It can’t be paid for any more.'}</p>
    <Link className={`${blueButton} mt-6 inline-flex items-center`} href={type === 'flight' ? '/flights' : '/hotels'}>Search again</Link>
  </div>;

  const pol = policies.policies;
  const items: [string, string[]][] = type === 'flight'
    ? (pol.segments ?? []).flatMap((s) => [[`${s.flightNumber} · Cancellation`, tierLines(s.cancellationPolicy?.tiers ?? [], 'departure')], [`${s.flightNumber} · Baggage`, [`${s.baggage.freeBaggageAllowanceBags} × ${s.baggage.freeBaggageAllowanceKg} kg included. Extra bags ${money(s.baggage.extraBaggagePrice)} each, max ${s.baggage.maxExtraBagsPerPassenger} per passenger.`]]] as [string, string[]][])
    : [['Cancellation', tierLines(pol.cancellationPolicy?.cancellationTiers ?? [], 'check-in')], ['Check-in / check-out', [`Check-in from ${pol.checkInOut?.checkInTime}, check-out until ${pol.checkInOut?.checkOutTime} (hotel local time).`]]];
  const mm = String(Math.floor(left / 60)).padStart(2, '0'), ss = String(left % 60).padStart(2, '0');

  return <>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-3"><Stepper steps={[type === 'flight' ? 'Passengers & baggage' : 'Rooms & guests', 'Summary & policies', 'Payment']} current={secret ? 2 : 1} />
      <span role="timer" aria-live="off" className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${left < 120 ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}><Icon name="clock" className="h-4 w-4" />Held for {mm}:{ss}</span></div>
    <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
      <section className="space-y-5">
        <div className={`${card} p-6`}><h2 className="font-bold">Booking summary <span className="font-normal text-slate-500">· {booking.bookingReference}</span></h2>
          {type === 'flight' ? <>
            {booking.segments?.map((s, i) => <p key={i} className="mt-3 text-lg font-semibold">{s.flightNumber} <span className="font-normal text-slate-500">· {i ? 'Return' : 'Outbound'} · {cabinLabel[s.cabinCategory]} · <SegmentTimes flightId={s.flightId} /></span></p>)}
            <ul className="mt-3 space-y-1 text-sm text-slate-600">{booking.passengers?.map((p, i) => <li key={i}>{p.firstName} {p.lastName} · {titleCase(p.passengerType)} · {p.passportNumber}{p.extraBags ? ` · +${p.extraBags} extra bag${p.extraBags > 1 ? 's' : ''}` : ''}</li>)}</ul>
          </> : <>
            <p className="mt-3 text-lg font-semibold">{booking.hotelName}</p><p className="text-slate-600">{day(booking.checkIn)} → {day(booking.checkOut)} · {booking.nights} night{booking.nights === 1 ? '' : 's'} · {booking.guests} guest{booking.guests === 1 ? '' : 's'}</p>
            <ul className="mt-3 space-y-1 text-sm text-slate-600">{booking.priceSnapshots?.map((r, i) => <li key={i}>Room {r.roomName} · {money(r.pricePerNight)} × {r.nights} nights = {money(r.subtotal)}</li>)}</ul>
          </>}
        </div>
        <div className={`${card} p-6`}><h3 className="flex items-center gap-2 font-bold"><Icon name="shield" className="h-4 w-4 text-blue-600" />Policies you’re agreeing to</h3>
          <dl className="mt-4 space-y-3">{items.map(([k, v]) => <div key={k} className="rounded-xl bg-slate-50 p-4"><dt className="font-semibold">{k}</dt>{v.map((line) => <dd key={line} className="mt-1 text-slate-600">{line}</dd>)}</div>)}</dl>
          <label className="mt-5 flex cursor-pointer items-start gap-3"><input type="checkbox" checked={agree} disabled={policies.accepted} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-4 w-4 accent-blue-600" /><span>I’ve read and accept these policies. <span className="text-slate-500">{policies.accepted ? `Accepted ${dateTime(policies.acceptedAt)}.` : 'You can’t pay until you accept. We record the time you accept.'}</span></span></label>
        </div>
      </section>
      <aside className={`${card} h-fit p-6`}>
        <div className="flex items-end justify-between"><span className="text-slate-600">Total</span><strong className="text-3xl text-blue-700">{money(booking.totalPrice, booking.currency)}</strong></div>
        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-800">{error}</p>}
        {waiting ? <div className="mt-6 flex items-center gap-3 rounded-xl bg-blue-50 p-4 text-blue-900" role="status"><span className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />Payment received — confirming your booking…</div>
          : !secret ? <button disabled={!agree || busy} onClick={startPayment} className={`${blueButton} mt-6 flex w-full items-center justify-center gap-2 disabled:opacity-50`}><Icon name="lock" className="h-4 w-4" />{busy ? 'Preparing payment…' : 'Continue to payment'}</button>
          : !stripePromise ? <p className="mt-6 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Card payments aren’t configured (missing NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY).</p>
          : <div className="mt-6"><div className="mb-3 flex items-center justify-between"><p className="font-semibold">Pay securely</p><span className="flex items-center gap-1.5 text-xs text-slate-500"><Icon name="lock" className="h-3.5 w-3.5" />Powered by Stripe</span></div>
            <Elements stripe={stripePromise} options={{ clientSecret: secret, appearance: { theme: 'stripe', variables: { colorPrimary: '#2563eb', borderRadius: '12px', fontFamily: 'DM Sans, system-ui, sans-serif' } } }}><PayForm total={booking.totalPrice} expired={expired} onPaid={() => setWaiting(true)} /></Elements>
            <p className="mt-3 text-xs text-slate-500">Card details go straight to Stripe — we never see or store your card number. Test card: 4242 4242 4242 4242, any future date, any CVC.</p></div>}
        <p className="mt-4 text-center text-xs text-slate-500">Changed your mind? Just leave — the hold is released automatically when the timer runs out.</p>
      </aside>
    </div>
  </>;
}
