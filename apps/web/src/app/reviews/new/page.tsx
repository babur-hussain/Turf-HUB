import { redirect } from 'next/navigation';

export default function ReviewsNewRedirectPage() {
  redirect('/me/reviews');
}
