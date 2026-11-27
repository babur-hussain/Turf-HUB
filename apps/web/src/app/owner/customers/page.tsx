import { PageShell } from '@/components/common/PageShell';

export const metadata = {
  title: 'Customer Directory | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerCustomersPage() {
  return (
    <PageShell
      title="Customer Directory"
      description="Player database, booking frequency, match history, and contact details."
      breadcrumbs={[{ label: 'Owner', href: '/owner' }, { label: 'Customers' }]}
      promptTarget="Prompt 14: Customer Directory & Retention"
    />
  );
}
