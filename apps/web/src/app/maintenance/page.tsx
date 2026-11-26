import { Wrench } from 'lucide-react';

export const metadata = {
  title: 'Under Scheduled Maintenance | TurfHub',
  robots: { index: false, follow: false },
};

export default function MaintenancePage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center text-center p-6 bg-muted/20">
      <div className="h-16 w-16 rounded-2xl bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 flex items-center justify-center mb-6 border border-amber-300">
        <Wrench className="h-8 w-8" />
      </div>
      <h1 className="text-3xl font-bold tracking-tight text-foreground">
        Scheduled Maintenance
      </h1>
      <p className="mt-3 text-sm text-muted-foreground max-w-md leading-relaxed">
        TurfHub is currently undergoing scheduled platform upgrades to improve your booking experience. We will be back online shortly.
      </p>
      <div className="mt-6 p-4 rounded-lg bg-card border border-border text-xs text-muted-foreground max-w-sm">
        For urgent turf assistance or ongoing slot issues, contact us at{' '}
        <span className="font-semibold text-foreground">support@turfhub.in</span>
      </div>
    </div>
  );
}
