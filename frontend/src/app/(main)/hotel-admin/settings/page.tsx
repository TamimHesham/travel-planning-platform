'use client';
import { useEffect, useState } from 'react';
import { Icon, PageTitle, Field, Skeleton, ErrorState, Confirm } from '@/components/ui';
import { card, input, blueButton, ghostButton } from '@/components/styles';
import { HotelPhoto } from '@/components/HotelPhoto';
import { useToast } from '@/components/providers';
import { patch, upload, checkImage, ApiError } from '@/lib/api';
import { useHotel } from '../useHotel';

type Form = { name: string; description: string; address: string; starRating: string; amenities: string; checkInTime: string; checkOutTime: string; houseRules: string; tiers: { days: string; pct: string }[] };

export default function Settings() {
  const { hotel, error, reload } = useHotel();
  const toast = useToast();
  const [f, setF] = useState<Form | null>(null);
  const [err, setErr] = useState('');
  const [removePhoto, setRemovePhoto] = useState<string | null>(null);
  useEffect(() => { if (hotel) setF({ name: hotel.name, description: hotel.description, address: hotel.address, starRating: String(hotel.starRating), amenities: hotel.amenities.join(', '), checkInTime: hotel.policy.checkInTime, checkOutTime: hotel.policy.checkOutTime, houseRules: hotel.policy.houseRules.join('\n'), tiers: hotel.policy.cancellationTiers.map((t) => ({ days: String(t.daysBeforeCheckIn), pct: String(t.refundPercentage) })) }); }, [hotel]);
  if (error) return <ErrorState message={error} onRetry={() => location.reload()} />;
  if (!hotel || !f) return <Skeleton rows={3} />;
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (!f!.name.trim() || !f!.address.trim()) return setErr('Name and address are required.');
    const tiers = f!.tiers.map((t) => ({ daysBeforeCheckIn: Number(t.days), refundPercentage: Number(t.pct) })).sort((a, b) => b.daysBeforeCheckIn - a.daysBeforeCheckIn);
    if (tiers.some((t) => !Number.isInteger(t.daysBeforeCheckIn) || t.daysBeforeCheckIn < 0 || t.refundPercentage < 0 || t.refundPercentage > 100)) return setErr('Tiers need whole days (0+) and a refund between 0 and 100%.');
    if (new Set(tiers.map((t) => t.daysBeforeCheckIn)).size !== tiers.length) return setErr('Each tier needs a different number of days.');
    try {
      await patch(`/hotels/${hotel!._id}`, { name: f!.name.trim(), description: f!.description.trim(), address: f!.address.trim(), starRating: Number(f!.starRating), amenities: f!.amenities.split(',').map((a) => a.trim()).filter(Boolean), policy: { checkInTime: f!.checkInTime, checkOutTime: f!.checkOutTime, houseRules: f!.houseRules.split('\n').map((r) => r.trim()).filter(Boolean), cancellationTiers: tiers } });
      toast('Hotel profile and policies saved.'); reload();
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); }
  }
  async function addPhotos(files: FileList | null) {
    const list = Array.from(files ?? []); if (!list.length) return;
    if (hotel!.photos.length + list.length > 5) return toast('A hotel can have at most 5 photos.', 'error');
    for (const file of list) { const bad = checkImage(file); if (bad) return toast(bad, 'error'); }
    const fd = new FormData(); list.forEach((file) => fd.append('files', file));
    try { await upload(`/hotels/${hotel!._id}/photos`, fd); toast('Photos uploaded.'); reload(); } catch (x) { toast(x instanceof ApiError ? x.message : 'Could not upload.', 'error'); }
  }
  return <>
    <PageTitle eyebrow={hotel.name} title="Hotel & policies" />
    <form onSubmit={save} className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
      <div className={`${card} space-y-4 p-6`}><h2 className="text-lg font-bold">Hotel profile</h2>
        <div className="grid grid-cols-[1fr_140px] gap-3"><Field label="Name"><input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Stars"><select className={input} value={f.starRating} onChange={(e) => setF({ ...f, starRating: e.target.value })}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></Field></div>
        <Field label="Address"><input className={input} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label="Description"><textarea rows={4} className={`${input} py-3`} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Amenities" hint="Comma separated"><input className={input} value={f.amenities} onChange={(e) => setF({ ...f, amenities: e.target.value })} /></Field>
        <div><p className="font-medium">Photos <span className="font-normal text-slate-500">({hotel.photos.length}/5 · JPG or PNG, max 5 MB)</span></p><div className="mt-2 flex flex-wrap gap-2">{hotel.photos.map((p) => <div key={p} className="relative"><HotelPhoto src={p} alt="Hotel photo" className="h-20 w-28 rounded-lg" /><button type="button" aria-label="Remove photo" onClick={() => setRemovePhoto(p)} className="absolute top-1 right-1 cursor-pointer rounded-full bg-white/90 p-1 text-rose-600 shadow"><Icon name="close" className="h-3 w-3" /></button></div>)}</div>
          {hotel.photos.length < 5 && <label className={`${ghostButton} mt-3 inline-flex cursor-pointer items-center gap-2`}><Icon name="image" className="h-4 w-4" />Add photos<input type="file" accept="image/jpeg,image/png" multiple className="sr-only" onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} /></label>}</div>
      </div>
      <div className="space-y-6"><div className={`${card} space-y-4 p-6`}><h2 className="text-lg font-bold">Policies</h2>
        <div className="grid grid-cols-2 gap-3"><Field label="Check-in from"><input type="time" className={input} value={f.checkInTime} onChange={(e) => setF({ ...f, checkInTime: e.target.value })} /></Field><Field label="Check-out until"><input type="time" className={input} value={f.checkOutTime} onChange={(e) => setF({ ...f, checkOutTime: e.target.value })} /></Field></div>
        <div><p className="font-medium">Cancellation tiers</p><ul className="mt-2 space-y-2">{f.tiers.map((t, i) => <li key={i} className="flex items-center gap-2"><input aria-label="Days before check-in" type="number" min={0} className={`${input} w-24`} value={t.days} onChange={(e) => setF({ ...f, tiers: f.tiers.map((x, j) => (j === i ? { ...x, days: e.target.value } : x)) })} /><span className="text-sm text-slate-500">+ days →</span><input aria-label="Refund percent" type="number" min={0} max={100} className={`${input} w-24`} value={t.pct} onChange={(e) => setF({ ...f, tiers: f.tiers.map((x, j) => (j === i ? { ...x, pct: e.target.value } : x)) })} /><span className="text-sm text-slate-500">%</span>{f.tiers.length > 1 && <button type="button" aria-label="Remove tier" onClick={() => setF({ ...f, tiers: f.tiers.filter((_, j) => j !== i) })} className="cursor-pointer p-2 text-rose-500"><Icon name="trash" className="h-4 w-4" /></button>}</li>)}</ul><button type="button" className="mt-2 cursor-pointer text-sm font-semibold text-blue-600" onClick={() => setF({ ...f, tiers: [...f.tiers, { days: '1', pct: '0' }] })}>+ Add tier</button></div>
        <Field label="House rules" hint="One per line"><textarea rows={3} className={`${input} py-3`} value={f.houseRules} onChange={(e) => setF({ ...f, houseRules: e.target.value })} /></Field></div>
        {err && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{err}</p>}
        <button className={`${blueButton} w-full`}>Save changes</button></div>
    </form>
    {removePhoto && <Confirm title="Remove this photo?" body="It will no longer show on your hotel page." action="Remove photo" onCancel={() => setRemovePhoto(null)} onConfirm={async () => { const p = removePhoto; setRemovePhoto(null); try { await patch(`/hotels/${hotel._id}`, { photos: hotel.photos.filter((x) => x !== p) }); toast('Photo removed.'); reload(); } catch (x) { toast(x instanceof ApiError ? x.message : 'Could not remove.', 'error'); } }} />}
  </>;
}
