import { PageShell } from '@/components/common/PageShell';

export const metadata = {
  title: 'Payouts & Ledger Statements | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerPayoutsPage() {
  return (
    <PageShell
      title="Payouts & Ledger Statements"
      description="Track Razorpay Route split transfers, platform commission deductions, settlement holds, and monthly tax invoices."
      breadcrumbs={[{ label: 'Owner', href: '/owner' }, { label: 'Payouts' }]}
      promptTarget="Prompt 14: Owner Ledger, Payouts & Statements"
    />
  );
}
