import { PageShell } from '@/components/common/PageShell';
import { OwnerScoringStrip } from '@/components/owner/OwnerScoringStrip';

export const metadata = {
  title: 'Slot Calendar & Grid | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerCalendarPage() {
  return (
    <div className="space-y-6">
      <PageShell
        title="Slot Calendar & Grid"
        description="Real-time multi-ground slot availability grid, maintenance blocks, and manual walk-in reservations."
        breadcrumbs={[{ label: 'Owner', href: '/owner' }, { label: 'Calendar' }]}
        promptTarget="Prompt 14: Interactive Slot Grid & Offline Bookings"
      />
      <OwnerScoringStrip />
    </div>
  );
}
