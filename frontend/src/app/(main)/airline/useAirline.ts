'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/providers';
import { get } from '@/lib/api';

export type Airline = { _id: string; name: string; code: string; logo: string | null; isActive: boolean };
export function useAirline() {
  const { user } = useAuth();
  const [airline, setAirline] = useState<Airline | null>(null);
  const [error, setError] = useState('');
  const id = user?.assignedProviderId;
  useEffect(() => { if (id) get<Airline>(`/airlines/${id}`).then(setAirline).catch(() => setError('Could not load your airline.')); else if (user) setError('Your account isn’t assigned to an airline yet. Ask an admin to assign one.'); }, [id, user]);
  return { airline, error, setAirline };
}
export type ReportFlight = { flight: { id: string; flightNumber: string; departureAtUtc: string; status: string }; bookings: { _id: string; bookingReference: string; cabinCategory: string; seats: number; passengerNames: string[]; status: string }[]; availabilityByCabin: { cabinCategory: string; capacity: number; booked: number; held: number; available: number }[] };
