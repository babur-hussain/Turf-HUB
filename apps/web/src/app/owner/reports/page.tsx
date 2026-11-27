import { PageShell } from '@/components/common/PageShell';

export const metadata = {
  title: 'Analytics & Revenue Reports | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerReportsPage() {
  return (
    <PageShell
      title="Analytics & Revenue Reports"
      description="Detailed occupancy charts, revenue breakdown, peak slot heatmaps, and sport distribution."
      breadcrumbs={[{ label: 'Owner', href: '/owner' }, { label: 'Reports' }]}
      promptTarget="Prompt 14: Reports & Analytics Visualizations"
    />
  );
}
