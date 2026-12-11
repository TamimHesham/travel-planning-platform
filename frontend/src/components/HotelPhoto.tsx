import { Icon } from '@/components/ui';

/** Hotel photo, or a calm placeholder when the hotel hasn't uploaded one yet. */
export function HotelPhoto({ src, alt, className = '' }: { src?: string; alt: string; className?: string }) {
  if (!src) return <div role="img" aria-label={`${alt} (no photo yet)`} className={`flex items-center justify-center bg-gradient-to-br from-blue-100 to-sky-50 text-blue-500 ${className}`}><Icon name="hotel" className="h-12 w-12" /></div>;
  return <img src={src} alt={alt} className={`object-cover ${className}`} />;
}
