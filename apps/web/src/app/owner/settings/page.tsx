import { PageShell } from '@/components/common/PageShell';

export const metadata = {
  title: 'Tenant & Venue Settings | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerSettingsPage() {
  return (
    <PageShell
      title="Tenant & Venue Settings"
      description="Manage business entity profile, bank account details, operating timezone, and notification preferences."
      breadcrumbs={[{ label: 'Owner', href: '/owner' }, { label: 'Settings' }]}
      promptTarget="Prompt 14: Tenant & Venue Settings"
    />
  );
}
