import { Skeleton } from '@/components/ui';

export default function Loading() {
  return <div className="pt-4"><div className="mb-7 h-9 w-72 animate-pulse rounded-lg bg-slate-200/70" /><Skeleton rows={4} /></div>;
}
