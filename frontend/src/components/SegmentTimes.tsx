'use client';
import { useEffect, useState } from 'react';
import { get } from '@/lib/api';
import { airportLocal } from '@/lib/format';
import type { FlightDetail } from '@/lib/types';

const cache = new Map<string, Promise<FlightDetail | null>>();
const load = (id: string) => { if (!cache.has(id)) cache.set(id, get<FlightDetail>(`/flights/${id}`).catch(() => null)); return cache.get(id)!; };

/** Shows a booked segment's route and times in each airport's local time (GEN-06), not the viewer's zone. */
export function SegmentTimes({ flightId }: { flightId: string }) {
  const [f, setF] = useState<FlightDetail | null>(null);
  useEffect(() => { load(flightId).then(setF); }, [flightId]);
  if (!f) return <span className="text-slate-400">Loading times…</span>;
  const d = airportLocal(f.departure.localDateTime), a = airportLocal(f.arrival.localDateTime);
  return <span>{f.departure.airport.iataCode} {d.date} {d.time} → {f.arrival.airport.iataCode} {a.date !== d.date ? `${a.date} ` : ''}{a.time} <span className="text-slate-400">(local times)</span></span>;
}
