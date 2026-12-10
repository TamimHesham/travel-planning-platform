'use client';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Skeleton } from '@/components/ui';
import { card, blueButton, ghostButton, dangerButton, input } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, post, patch, del, ApiError } from '@/lib/api';
/** The part of a hotel reservation the review box needs. */
type Stay = { _id: string; hotelId?: string };

type Review = { _id: string; rating: number; review?: string; reservationId: string };

function Stars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return <div className="flex gap-1" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => onChange(n)} className={`cursor-pointer text-3xl ${n <= value ? 'text-amber-500' : 'text-slate-300'}`}>★</button>)}</div>;
}

/** HTL-23: one rating + optional review per completed stay, with edit and delete. */
export function ReviewBox({ booking }: { booking: Stay }) {
  const toast = useToast();
  const [mine, setMine] = useState<Review | null | undefined>(undefined);
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    let found: Review | null = null;
    for (let p = 1; p <= 10 && !found; p++) {
      const r = await get<{ data: Review[]; pagination: { pages: number } }>(`/hotels/${booking.hotelId}/reviews`, { page: p }).catch(() => null);
      if (!r) break;
      found = r.data.find((x) => String(x.reservationId) === booking._id) ?? null;
      if (p >= r.pagination.pages) break;
    }
    setMine(found);
    if (found) { setRating(found.rating); setText(found.review ?? ''); }
  }, [booking]);
  useEffect(() => { load(); }, [load]);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    try {
      if (mine) await patch(`/hotels/${booking.hotelId}/reviews/${mine._id}`, { rating, review: text.trim() || undefined });
      else await post(`/hotels/${booking.hotelId}/reviews`, { reservationId: booking._id, rating, review: text.trim() || undefined });
      toast(mine ? 'Review updated.' : 'Thanks for your review!'); setEditing(false); load();
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save your review.'); }
  }
  async function remove() {
    try { await del(`/hotels/${booking.hotelId}/reviews/${mine!._id}`); toast('Review deleted.'); setConfirm(false); setText(''); setRating(5); load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not delete.'); }
  }
  if (mine === undefined) return <Skeleton rows={1} />;
  return <div className={`${card} p-6`}><h2 className="font-bold">Your review</h2>
    {mine && !editing ? <><p className="mt-3 text-2xl text-amber-500" aria-label={`${mine.rating} out of 5`}>{'★'.repeat(mine.rating)}<span className="text-slate-300">{'★'.repeat(5 - mine.rating)}</span></p>{mine.review && <p className="mt-2 text-slate-600">{mine.review}</p>}<div className="mt-4 flex gap-3"><button className={ghostButton} onClick={() => setEditing(true)}>Edit</button><button className={`${ghostButton} text-rose-600`} onClick={() => setConfirm(true)}>Delete</button></div></>
      : <form onSubmit={save} className="mt-3 space-y-4"><Stars value={rating} onChange={setRating} /><label className="block font-medium">Tell other travellers about your stay <span className="font-normal text-slate-500">(optional)</span><textarea maxLength={1000} rows={4} className={`${input} mt-2 py-3`} value={text} onChange={(e) => setText(e.target.value)} /></label><div className="flex gap-3"><button className={blueButton}>{mine ? 'Save changes' : 'Post review'}</button>{mine && <button type="button" className={ghostButton} onClick={() => setEditing(false)}>Cancel</button>}</div></form>}
    {err && <p role="alert" className="mt-3 text-sm font-medium text-rose-600">{err}</p>}
    {confirm && <Modal title="Delete your review?" onClose={() => setConfirm(false)}><p className="text-slate-600">This removes your rating and comment from the hotel page. You can write a new one later.</p><div className="mt-6 flex gap-3"><button className={ghostButton} onClick={() => setConfirm(false)}>Keep it</button><button className={`${dangerButton} flex-1`} onClick={remove}>Delete review</button></div></Modal>}
  </div>;
}
