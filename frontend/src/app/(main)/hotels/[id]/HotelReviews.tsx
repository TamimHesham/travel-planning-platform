import Link from 'next/link';
import { card } from '@/components/styles';
import { ReportButton } from '@/components/ReportButton';
import { AdminModerate } from '@/components/AdminModerate';
import { day } from '@/lib/format';

export type Review = { _id: string; rating: number; review?: string; authorName: string; createdAt: string };
type Page = { data: Review[]; pagination: { page: number; pages: number; total: number } };

/** HTL-24: a hotel's reviews, newest first, 10 per page. */
export function HotelReviews({ hotelId, reviews, rpage, stay }: { hotelId: string; reviews: Page | null; rpage: number; stay: string }) {
  return <section className={`${card} p-6`}><h2 className="text-xl font-bold">Guest reviews {reviews ? <span className="text-base font-normal text-slate-500">· {reviews.pagination.total}</span> : null}</h2>
        {reviews?.data.length ? <ul className="mt-4 divide-y divide-slate-100">{reviews.data.map((r) => <li key={r._id} className="py-4"><div className="flex items-center justify-between gap-3"><p className="font-semibold">{r.authorName}</p><span className="text-amber-500" aria-label={`${r.rating} out of 5`}>{'★'.repeat(r.rating)}<span className="text-slate-300">{'★'.repeat(5 - r.rating)}</span></span></div>{r.review && <p className="mt-1 text-slate-600">{r.review}</p>}<div className="mt-1 flex items-center gap-3"><p className="text-xs text-slate-500">{day(r.createdAt)}</p><ReportButton small targetType="review" targetId={r._id} /><AdminModerate small contentType="review" contentId={r._id} /></div></li>)}</ul> : <p className="mt-3 text-slate-600">No reviews yet. Guests can review after their stay.</p>}
        {reviews && reviews.pagination.pages > 1 && <nav className="mt-4 flex gap-2" aria-label="Review pages">{rpage > 1 && <Link className="rounded-xl border border-slate-200 px-4 py-2 font-semibold" href={`/hotels/${hotelId}?${stay}&rpage=${rpage - 1}`}>Previous</Link>}{rpage < reviews.pagination.pages && <Link className="rounded-xl border border-slate-200 px-4 py-2 font-semibold" href={`/hotels/${hotelId}?${stay}&rpage=${rpage + 1}`}>Next</Link>}</nav>}</section>;
}
