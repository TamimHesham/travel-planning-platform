import type { Metadata } from 'next';
import { referenceData } from '@/lib/reference';
import { ItineraryList } from './ItineraryList';

export const metadata: Metadata = { title: 'Itineraries' };

export default async function ItinerariesPage() {
  const { countries } = await referenceData();
  return <ItineraryList countries={countries} />;
}
