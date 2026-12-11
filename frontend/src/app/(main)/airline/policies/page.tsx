'use client';
import { useEffect, useState } from 'react';
import { Icon, PageTitle, Skeleton, ErrorState } from '@/components/ui';
import { card, input, blueButton, ghostButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { get, patch, ApiError } from '@/lib/api';
import { useAirline } from '../useAirline';

type Row = { days: string; pct: string };

export default function AirlinePolicies() {
  const { airline, error } = useAirline();
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { if (airline) get<{ tiers: { daysBeforeDeparture: number; refundPercentage: number }[] } | null>(`/airlines/${airline._id}/cancellation-policy`).then((p) => setRows(p?.tiers?.length ? p.tiers.map((t) => ({ days: String(t.daysBeforeDeparture), pct: String(t.refundPercentage) })) : [{ days: '14', pct: '90' }, { days: '7', pct: '50' }])).catch(() => setRows([{ days: '7', pct: '50' }])); }, [airline]);
  if (error) return <ErrorState message={error} onRetry={() => location.reload()} />;
  if (!rows || !airline) return <Skeleton rows={2} />;
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const tiers = rows!.map((r) => ({ daysBeforeDeparture: Number(r.days), refundPercentage: Number(r.pct) }));
    if (tiers.some((t) => !Number.isInteger(t.daysBeforeDeparture) || t.daysBeforeDeparture < 0)) return setErr('Days must be whole numbers, 0 or more.');
    if (tiers.some((t) => Number.isNaN(t.refundPercentage) || t.refundPercentage < 0 || t.refundPercentage > 100)) return setErr('Refunds must be between 0 and 100%.');
    if (new Set(tiers.map((t) => t.daysBeforeDeparture)).size !== tiers.length) return setErr('Each tier needs a different number of days.');
    const sorted = [...tiers].sort((a, b) => b.daysBeforeDeparture - a.daysBeforeDeparture);
    if (sorted.some((t, i) => i && t.refundPercentage > sorted[i - 1].refundPercentage)) return setErr('Refunds should not increase as departure gets closer.');
    try { await patch(`/airlines/${airline!._id}/cancellation-policy`, { tiers: sorted }); setRows(sorted.map((t) => ({ days: String(t.daysBeforeDeparture), pct: String(t.refundPercentage) }))); toast('Policy saved. It applies to new bookings.'); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); }
  }
  return <>
    <PageTitle eyebrow={airline.name} title="Cancellation policy" />
    <form onSubmit={save} className={`${card} max-w-2xl p-6`}>
      <p className="text-slate-600">Travellers see these tiers before they pay. A booking cancelled at least <em>N</em> days before departure gets the matching refund; later than every tier means no refund.</p>
      <ul className="mt-5 space-y-3">{rows.map((r, i) => <li key={i} className="flex flex-wrap items-end gap-3 rounded-xl bg-slate-50 p-4"><label className="text-sm font-medium">Days before departure<input type="number" min={0} className={`${input} mt-1 w-40`} value={r.days} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, days: e.target.value } : x)))} /></label><label className="text-sm font-medium">Refund %<input type="number" min={0} max={100} className={`${input} mt-1 w-32`} value={r.pct} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, pct: e.target.value } : x)))} /></label>{rows.length > 1 && <button type="button" aria-label="Remove tier" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="mb-1 cursor-pointer rounded-lg p-2 text-rose-500 hover:bg-rose-50"><Icon name="trash" className="h-4 w-4" /></button>}</li>)}</ul>
      <button type="button" className={`${ghostButton} mt-3 flex items-center gap-2`} onClick={() => setRows([...rows, { days: '1', pct: '0' }])}><Icon name="plus" className="h-4 w-4" />Add tier</button>
      {err && <p role="alert" className="mt-4 text-sm font-medium text-rose-600">{err}</p>}
      <button className={`${blueButton} mt-6`}>Save policy</button>
    </form>
  </>;
}
