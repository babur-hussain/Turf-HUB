import { Spinner } from '@/components/ui/Spinner';

export default function Loading() {
  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center p-8">
      <Spinner size="lg" label="Loading content..." />
      <p className="mt-3 text-sm text-muted-foreground font-medium animate-pulse">
        Loading Turf Host...
      </p>
    </div>
  );
}
