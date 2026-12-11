'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/ui';
import { input, card } from '@/components/styles';
import { PLATFORM_CURRENCY } from '@/lib/format';

export function HotelFilters() {
  const router = useRouter();
  const sp = useSearchParams();
  const [min, setMin] = useState(sp.get('minPrice') ?? '');
  const [max, setMax] = useState(sp.get('maxPrice') ?? '');
  const rating = sp.get('minRating') ?? '';
  const bad = min !== '' && max !== '' && Number(min) > Number(max);
  const apply = (patch: Record<string, string | null>) => { const p = new URLSearchParams(sp.toString()); Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k))); router.push(`/hotels?${p}`); };
  return <aside className={`${card} h-fit p-5`} aria-label="Filters">
    <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 font-bold"><Icon name="filter" className="h-4 w-4" />Filters</h2><button className="cursor-pointer text-xs font-semibold text-blue-600" onClick={() => { setMin(''); setMax(''); apply({ minPrice: null, maxPrice: null, minRating: null }); }}>Clear all</button></div>
    <form className="border-b border-slate-100 py-4" onSubmit={(e) => { e.preventDefault(); if (!bad) apply({ minPrice: min || null, maxPrice: max || null }); }}>
      <p className="mb-3 font-semibold">Price per night ({PLATFORM_CURRENCY})</p>
      <div className="grid grid-cols-2 gap-2"><input type="number" min={0} placeholder="Min" aria-label="Minimum nightly price" value={min} onChange={(e) => setMin(e.target.value)} className={`${input} min-h-10 px-3`} /><input type="number" min={0} placeholder="Max" aria-label="Maximum nightly price" value={max} onChange={(e) => setMax(e.target.value)} className={`${input} min-h-10 px-3 ${bad ? 'border-rose-400' : ''}`} /></div>
      {bad && <p role="alert" className="mt-2 text-xs font-medium text-rose-600">Minimum price can’t be higher than the maximum.</p>}
      <button disabled={bad} className="mt-3 min-h-9 w-full cursor-pointer rounded-lg bg-slate-100 text-sm font-semibold hover:bg-slate-200 disabled:opacity-50">Apply price</button>
      <p className="mt-2 text-xs text-slate-500">Uses each hotel’s cheapest room that fits your search.</p>
    </form>
    <fieldset className="py-4"><legend className="mb-3 font-semibold">Minimum guest rating</legend>{['', '3', '4', '4.5'].map((v) => <label key={v} className="flex min-h-8 cursor-pointer items-center gap-2 text-slate-700"><input type="radio" name="rating" checked={rating === v} onChange={() => apply({ minRating: v || null })} className="h-4 w-4 accent-blue-600" />{v ? `${v}+ ★` : 'Any (includes unrated)'}</label>)}</fieldset>
  </aside>;
}

export function HotelSort({ value }: { value: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  return <label className="flex items-center gap-2 text-slate-600">Sort by<select aria-label="Sort hotels" value={value} onChange={(e) => { const p = new URLSearchParams(sp.toString()); p.set('sort', e.target.value); router.push(`/hotels?${p}`); }} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-[#17223b]"><option value="price">Lowest price</option><option value="price_desc">Highest price</option><option value="rating">Top rated</option></select></label>;
}
