import { PageShell } from '@/components/common/PageShell';

export const metadata = {
  title: 'Manage Venue | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerVenueDetailsPage({ params }: { params: { id: string } }) {
  return (
    <PageShell
      title="Manage Venue"
      description={`Edit configuration, ground courts, photos, and amenities for venue #${params.id}.`}
      breadcrumbs={[
        { label: 'Owner', href: '/owner' },
        { label: 'Venues', href: '/owner/venues' },
        { label: `#${params.id}` },
      ]}
      backHref="/owner/venues"
      promptTarget="Prompt 14: Owner Venues & Ground Management"
    />
  );
}
