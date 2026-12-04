import { PageShell } from '@/components/common/PageShell';
import { OwnerScoringStrip } from '@/components/owner/OwnerScoringStrip';

export const metadata = {
  title: 'Bookings Management | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerBookingsPage() {
  return (
    <div className="space-y-6">
      <PageShell
        title="Bookings Management"
        description="View, filter, confirm, and manage online bookings and walk-in reservations."
        breadcrumbs={[{ label: 'Owner', href: '/owner' }, { label: 'Bookings' }]}
        promptTarget="Prompt 14: Owner Bookings Management"
      />
      <OwnerScoringStrip />
    </div>
  );
}
