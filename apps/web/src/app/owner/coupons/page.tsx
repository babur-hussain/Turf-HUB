import { PageShell } from '@/components/common/PageShell';
import { Button } from '@/components/ui/Button';

export const metadata = {
  title: 'Promotions & Coupons | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerCouponsPage() {
  return (
    <PageShell
      title="Coupons & Discount Codes"
      description="Create promotional promo codes, percentage discounts, flat rupee off, and usage limits."
      breadcrumbs={[{ label: 'Owner', href: '/owner' }, { label: 'Coupons' }]}
      promptTarget="Prompt 14: Promotional Discounts & Coupons"
      actions={<Button>Create Coupon</Button>}
    />
  );
}
