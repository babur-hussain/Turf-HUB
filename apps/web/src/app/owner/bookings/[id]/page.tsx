import { PageShell } from '@/components/common/PageShell';

export const metadata = {
  title: 'Booking Details | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerBookingDetailsPage({ params }: { params: { id: string } }) {
  return (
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
  );
}
