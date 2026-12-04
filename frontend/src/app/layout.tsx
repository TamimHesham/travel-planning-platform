import type { Metadata } from 'next';
import '@fontsource-variable/dm-sans';
import './globals.css';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  title: { default: 'roam. — flights, stays and trip planning', template: '%s · roam.' },
  description: 'Search flights and hotels, plan day-by-day itineraries with budgets, and share travel stories.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en">
    <body className="bg-[#f7f8fb] font-sans text-sm text-[#17223b] antialiased">
      <Providers>{children}</Providers>
    </body>
  </html>;
}
