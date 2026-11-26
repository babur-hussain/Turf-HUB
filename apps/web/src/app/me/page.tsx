import { redirect } from 'next/navigation';

export default function PlayerRootPage() {
  redirect('/me/bookings');
}
