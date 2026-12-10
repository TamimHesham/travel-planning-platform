import { Suspense } from 'react';
import type { Metadata } from 'next';
import { Skeleton } from '@/components/ui';
import { referenceData } from '@/lib/reference';
import { PassengerForm } from './PassengerForm';

export const metadata: Metadata = { title: 'Passengers' };

export default async function BookFlight() {
  const { countries } = await referenceData();
  return <Suspense fallback={<Skeleton rows={3} />}><PassengerForm countries={countries} /></Suspense>;
}
