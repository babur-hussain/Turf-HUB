import { PageShell } from '@/components/common/PageShell';
import { OwnerScoringStrip } from '@/components/owner/OwnerScoringStrip';

export const metadata = {
  title: 'Booking Details | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerBookingDetailsPage({ params }: { params: { id: string } }) {
  return (
    <div className="space-y-6">
      <PageShell
        title="Booking Details"
        description={`Customer details, slot schedule, split payout breakdown, and check-in status for booking #${params.id}.`}
        breadcrumbs={[
          { label: 'Owner', href: '/owner' },
          { label: 'Bookings', href: '/owner/bookings' },
          { label: `#${params.id}` },
        ]}
        backHref="/owner/bookings"
        promptTarget="Prompt 14: Owner Bookings Management"
      />
      <OwnerScoringStrip singleBookingId={params.id} />
    </div>
  );
}
