'use client';
import { useCallback, useEffect, useState } from 'react';
import { get } from '@/lib/api';
import type { Hotel } from '@/lib/types';
import type { Room } from '../hotels/[id]/RoomPicker';

export type ModHotel = Hotel & { rooms: (Room & { isActive: boolean; currency: string })[] };
/** The hotel this moderator manages (moderators are assigned to one hotel). */
export function useHotel() {
  const [hotel, setHotel] = useState<ModHotel | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const list = await get<Hotel[]>('/hotels/moderator/assigned', { page: 1 });
      if (!list.length) return setError('You aren’t assigned to a hotel yet. Ask an admin to assign one.');
      setHotel(await get<ModHotel>(`/hotels/${list[0]._id}`));
    } catch { setError('Could not load your hotel.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { hotel, error, reload: load };
}
export type Reservation = { id: string; reference: string; user: { id: string; name: string }; dates: { start: string; end: string }; amount: { value: number; currency: string }; status: string };
