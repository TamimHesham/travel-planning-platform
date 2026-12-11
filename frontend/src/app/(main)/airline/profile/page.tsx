'use client';
import { useEffect, useState } from 'react';
import { Icon, PageTitle, Field, Skeleton, ErrorState } from '@/components/ui';
import { card, input, blueButton, ghostButton } from '@/components/styles';
import { useToast } from '@/components/providers';
import { patch, upload, checkImage, ApiError } from '@/lib/api';
import { useAirline } from '../useAirline';

export default function AirlineProfile() {
  const { airline, error, setAirline } = useAirline();
  const toast = useToast();
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { if (airline) setName(airline.name); }, [airline]);
  if (error) return <ErrorState message={error} onRetry={() => location.reload()} />;
  if (!airline) return <Skeleton rows={2} />;
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (!name.trim()) return setErr('Enter the airline name.');
    try { setAirline({ ...airline!, ...(await patch<typeof airline>(`/airlines/${airline!._id}`, { name: name.trim() })) }); toast('Airline profile saved.'); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); }
  }
  async function logo(file: File | undefined) {
    if (!file) return; const bad = checkImage(file); if (bad) return toast(bad, 'error');
    const fd = new FormData(); fd.append('file', file);
    try { setAirline({ ...airline!, ...(await upload<typeof airline>(`/airlines/${airline!._id}/logo`, fd)) }); toast('Logo updated.'); } catch (x) { toast(x instanceof ApiError ? x.message : 'Could not upload.', 'error'); }
  }
  return <>
    <PageTitle eyebrow="What travellers see on search results" title="Airline profile" />
    <div className="grid max-w-4xl gap-6 md:grid-cols-[1fr_260px]">
      <form onSubmit={save} className={`${card} space-y-4 p-6`}><Field label="Airline name" error={err}><input className={input} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="Airline code" hint="Set by the platform admin."><input className={`${input} bg-slate-50 text-slate-500`} value={airline.code} readOnly /></Field><button className={blueButton}>Save profile</button></form>
      <div className={`${card} p-6 text-center`}><p className="font-semibold">Logo</p>{airline.logo ? <img src={airline.logo} alt={`${airline.name} logo`} className="mx-auto mt-4 h-28 w-28 rounded-2xl object-contain" /> : <div className="mx-auto mt-4 flex h-28 w-28 items-center justify-center rounded-2xl bg-blue-50 text-blue-600"><Icon name="plane" className="h-10 w-10" /></div>}
        <label className={`${ghostButton} mt-4 flex cursor-pointer items-center justify-center gap-2`}><Icon name="image" className="h-4 w-4" />{airline.logo ? 'Replace logo' : 'Upload logo'}<input type="file" accept="image/jpeg,image/png" className="sr-only" onChange={(e) => { logo(e.target.files?.[0]); e.target.value = ''; }} /></label><p className="mt-2 text-xs text-slate-500">One JPG or PNG, up to 5 MB.</p></div>
    </div>
  </>;
}
