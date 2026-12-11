import type { Metadata } from 'next';
import { referenceData } from '@/lib/reference';
import { Editor } from './Editor';

export const metadata: Metadata = { title: 'Itinerary' };

export default async function ItineraryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { cities, countries, airports } = await referenceData();
  return <Editor id={id} cities={cities} countries={countries} airports={airports} />;
}
