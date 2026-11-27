import { PageShell } from '@/components/common/PageShell';
import { Button } from '@/components/ui/Button';

export const metadata = {
  title: 'Staff & Team Roles | Turf Host',
  robots: { index: false, follow: false },
};

export default function OwnerStaffPage() {
  return (
    <PageShell
      title="Staff & Permissions"
      description="Invite turf managers and ground receptionists with granular role-based permissions."
      breadcrumbs={[{ label: 'Owner', href: '/owner' }, { label: 'Staff' }]}
      promptTarget="Prompt 14: Staff Management & Permissions"
      actions={<Button>Invite Staff Member</Button>}
    />
  );
}
