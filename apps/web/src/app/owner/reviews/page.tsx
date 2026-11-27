import { PageShell } from '@/components/common/PageShell';

export const metadata = {
  title: 'Customer Reviews | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerReviewsPage() {
  return (
    <PageShell
      title="Customer Reviews"
      description="View player feedback, respond to ratings, and monitor ground satisfaction metrics."
      breadcrumbs={[{ label: 'Owner', href: '/owner' }, { label: 'Reviews' }]}
      promptTarget="Prompt 14: Customer Reviews & Ratings"
    />
  );
}
