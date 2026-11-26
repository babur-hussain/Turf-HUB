import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { Compass } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">
      <div className="h-16 w-16 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-6">
        <Compass className="h-8 w-8" />
      </div>
      <h1 className="text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl">
        404
      </h1>
      <h2 className="text-xl font-semibold text-foreground mt-2">
        Page Not Found
      </h2>
      <p className="mt-2 text-sm text-muted-foreground max-w-md">
        The page or sports ground you were looking for doesn&apos;t exist or may have been moved.
      </p>
      <div className="mt-6 flex items-center gap-3">
        <Button asChild>
          <Link href="/">Back to Home</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/venues">Find Grounds</Link>
        </Button>
      </div>
    </div>
  );
}
