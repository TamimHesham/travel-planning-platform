'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/ui';
import { blueButton } from '@/components/styles';
import { useAuth, useToast } from '@/components/providers';
import { post, ApiError } from '@/lib/api';

export function CloneButton({ id, ownerId }: { id: string; ownerId: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!user) return <Link href={`/login?next=/explore/${id}`} className={`${blueButton} flex items-center gap-2`}><Icon name="copy" className="h-4 w-4" />Sign in to copy</Link>;
  if (user.role !== 'traveler') return null;
  if (user.id === ownerId) return <Link href={`/itineraries/${id}`} className={`${blueButton} flex items-center gap-2`}><Icon name="pen" className="h-4 w-4" />Edit your itinerary</Link>;
  return <button disabled={busy} className={`${blueButton} flex items-center gap-2`} onClick={async () => { setBusy(true); try { const c = await post<{ _id: string }>(`/itineraries/${id}/clone`); toast('Copied to your itineraries.'); router.push(`/itineraries/${c._id}`); } catch (e) { toast(e instanceof ApiError ? e.message : 'Could not copy.', 'error'); setBusy(false); } }}><Icon name="copy" className="h-4 w-4" />{busy ? 'Copying…' : 'Copy to my itineraries'}</button>;
}
