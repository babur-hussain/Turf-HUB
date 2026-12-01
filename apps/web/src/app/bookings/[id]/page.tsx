import { redirect } from 'next/navigation';

export default function BookingPassRedirectPage({
  params,
}: {
  params: { id: string };
}) {
  redirect(`/me/bookings/${params.id}`);
}
