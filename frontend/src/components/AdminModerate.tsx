'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, Confirm } from '@/components/ui';
import { ghostButton } from '@/components/styles';
import { useAuth, useToast } from '@/components/providers';
import { patch, ApiError } from '@/lib/api';

/** GEN-10: an admin can hide or delete content straight from where it is shown. */
export function AdminModerate({ contentType, contentId, small, after }: { contentType: 'post' | 'comment' | 'review' | 'itinerary'; contentId: string; small?: boolean; after?: string }) {
  const { user } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [decision, setDecision] = useState<'hide' | 'delete' | null>(null);
  if (user?.role !== 'admin') return null;
  const cls = small ? 'cursor-pointer text-xs font-semibold' : `${ghostButton} flex items-center gap-2`;
  return <>
    <button className={`${cls} text-amber-700`} onClick={() => setDecision('hide')}>{!small && <Icon name="eye" className="h-4 w-4" />}Hide</button>
    <button className={`${cls} text-rose-600`} onClick={() => setDecision('delete')}>{!small && <Icon name="trash" className="h-4 w-4" />}Delete</button>
    {decision && <Confirm title={`${decision === 'hide' ? 'Hide' : 'Delete'} this ${contentType}?`} body={decision === 'hide' ? 'Only its owner will still see it. The owner is notified and it’s recorded in the audit log.' : 'It is permanently removed. The owner is notified and it’s recorded in the audit log.'} action={decision === 'hide' ? 'Hide' : 'Delete'} onCancel={() => setDecision(null)} onConfirm={async () => { const d = decision; setDecision(null); try { await patch(`/admin/content/${contentType}/${contentId}`, { decision: d }); toast(`${contentType[0].toUpperCase()}${contentType.slice(1)} ${d === 'hide' ? 'hidden' : 'deleted'}.`); if (after) router.push(after); else router.refresh(); } catch (e) { toast(e instanceof ApiError ? e.message : 'Could not moderate.', 'error'); } }} />}
  </>;
}
