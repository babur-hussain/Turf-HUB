import { NextRequest, NextResponse } from 'next/server';

/**
 * Razorpay redirect-mode POST callback handler for in-app browsers (Instagram/WhatsApp/3DS).
 * Verifies/forwards gateway payload to backend sync endpoint and redirects cleanly to checkout page.
 */
async function handleCallback(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const bookingId = searchParams.get('bookingId') || '';
  const checkoutToken = searchParams.get('token') || '';
  const appOrigin = process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin;

  if (!bookingId) {
    return NextResponse.redirect(new URL('/me/bookings', appOrigin), 303);
  }

  let razorpayPaymentId = searchParams.get('razorpay_payment_id') || '';
  let razorpayOrderId = searchParams.get('razorpay_order_id') || '';
  let razorpaySignature = searchParams.get('razorpay_signature') || '';
  let errorDescription = searchParams.get('error[description]') || '';

  if (req.method === 'POST') {
    const contentType = req.headers.get('content-type') || '';
    try {
      if (
        contentType.includes('application/x-www-form-urlencoded') ||
        contentType.includes('multipart/form-data')
      ) {
        const form = await req.formData();
        razorpayPaymentId = String(form.get('razorpay_payment_id') || razorpayPaymentId || '');
        razorpayOrderId = String(form.get('razorpay_order_id') || razorpayOrderId || '');
        razorpaySignature = String(form.get('razorpay_signature') || razorpaySignature || '');
        errorDescription = String(form.get('error[description]') || errorDescription || '');
      } else {
        const body = await req.json().catch(() => ({}));
        razorpayPaymentId = body.razorpay_payment_id || razorpayPaymentId;
        razorpayOrderId = body.razorpay_order_id || razorpayOrderId;
        razorpaySignature = body.razorpay_signature || razorpaySignature;
        errorDescription = body.error?.description || errorDescription;
      }
    } catch {
      // Fall through cleanly to checkout verifying/recovery page
    }
  }

  const checkoutPageUrl = new URL(`/checkout/${encodeURIComponent(bookingId)}`, appOrigin);

  if (errorDescription && !razorpayPaymentId) {
    checkoutPageUrl.searchParams.set('payment_error', errorDescription);
    return NextResponse.redirect(checkoutPageUrl, 303);
  }

  if (razorpayPaymentId && razorpayOrderId && razorpaySignature && checkoutToken) {
    const apiBase = (
      process.env.INTERNAL_API_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      'https://server.turfhub.lfvs.in/v1'
    ).replace(/\/+$/, '');

    try {
      const syncRes = await fetch(
        `${apiBase}/bookings/${encodeURIComponent(bookingId)}/payment/sync-public`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            checkoutToken,
            razorpayPaymentId,
            razorpayOrderId,
            razorpaySignature,
          }),
          cache: 'no-store',
        },
      );
      if (syncRes.ok) {
        const data = await syncRes.json().catch(() => ({}));
        checkoutPageUrl.searchParams.set(
          'callback',
          data?.isConfirmed || data?.status === 'CONFIRMED' ? 'confirmed' : 'verifying',
        );
        return NextResponse.redirect(checkoutPageUrl, 303);
      }
    } catch {
      // Redirect to checkout page which runs authenticated polling & recovery
    }
  }

  checkoutPageUrl.searchParams.set('callback', 'verifying');
  return NextResponse.redirect(checkoutPageUrl, 303);
}

export async function POST(req: NextRequest) {
  return handleCallback(req);
}

export async function GET(req: NextRequest) {
  return handleCallback(req);
}
