'use client';
import { useState } from 'react';
import { Icon, Modal, Field } from '@/components/ui';
import { input, ghostButton, blueButton } from '@/components/styles';
import { useAuth, useToast } from '@/components/providers';
import { post, ApiError } from '@/lib/api';

/** GEN-09: any signed-in traveller can report a post, comment, review or itinerary (once each). */
export function ReportButton({ targetType, targetId, small }: { targetType: 'post' | 'comment' | 'review' | 'itinerary'; targetId: string; small?: boolean }) {
  const { user } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  if (!user || user.role !== 'traveler') return null;
  async function send(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    if (reason.trim().length < 5) return setErr('Tell us a little more (at least 5 characters).');
    try { await post('/reports', { targetType, targetId, reason: reason.trim() }); toast('Thanks — our team will review it.'); setOpen(false); setReason(''); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not send the report.'); }
  }
  return <>
    <button onClick={() => setOpen(true)} className={small ? 'flex cursor-pointer items-center gap-1 text-xs font-semibold text-slate-400 hover:text-rose-600' : `${ghostButton} flex items-center gap-2`}><Icon name="flag" className={small ? 'h-3.5 w-3.5' : 'h-4 w-4'} />Report</button>
    {open && <Modal title={`Report this ${targetType}`} onClose={() => setOpen(false)}><form onSubmit={send} className="space-y-4"><Field label="What’s wrong?" error={err}><textarea rows={4} maxLength={500} className={`${input} py-3`} value={reason} onChange={(e) => setReason(e.target.value)} /></Field><div className="flex gap-3"><button type="button" className={ghostButton} onClick={() => setOpen(false)}>Cancel</button><button className={`${blueButton} flex-1`}>Send report</button></div></form></Modal>}
  </>;
}
