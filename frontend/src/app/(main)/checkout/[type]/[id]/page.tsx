import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Checkout } from './Checkout';

export const metadata: Metadata = { title: 'Checkout' };

export default async function CheckoutPage({ params }: { params: Promise<{ type: string; id: string }> }) {
  const { type, id } = await params;
  if (type !== 'flight' && type !== 'hotel') notFound();
  return <Checkout type={type} id={id} />;
}
