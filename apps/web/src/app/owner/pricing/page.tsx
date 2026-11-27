import { PageShell } from '@/components/common/PageShell';
import { Button } from '@/components/ui/Button';

export const metadata = {
  title: 'Pricing & Slot Rates | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerPricingPage() {
  return (
    <PageShell
      title="Pricing & Peak Hour Rates"
      description="Configure hourly slot pricing, weekend surcharges, peak night rates, and custom seasonal tiers."
      breadcrumbs={[{ label: 'Owner', href: '/owner' }, { label: 'Pricing' }]}
      promptTarget="Prompt 14: Dynamic Slot Pricing & Peak Rules"
      actions={<Button>Add Pricing Rule</Button>}
    />
  );
}
