import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { TripDetail } from './TripDetail';

export const metadata: Metadata = { title: 'Booking' };

export default async function TripPage({ params }: { params: Promise<{ type: string; id: string }> }) {
  const { type, id } = await params;
  if (type !== 'flight' && type !== 'hotel') notFound();
  return <TripDetail type={type} id={id} />;
}
