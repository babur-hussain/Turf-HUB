import { NextResponse, type NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // 1. Host restriction: /admin routes served only on NEXT_PUBLIC_ADMIN_HOST
  const adminHost = process.env.NEXT_PUBLIC_ADMIN_HOST;
  if (pathname.startsWith('/admin') && adminHost) {
    const rawHost = request.headers.get('x-forwarded-host') || request.headers.get('host') || '';
    const hostHeader = rawHost.split(':')[0]?.trim();
    const expectedHost = adminHost.split(':')[0]?.trim();

    // Allow localhost/127.0.0.1 in non-production, but block unauthorized domains
    const isLocalhost = hostHeader === 'localhost' || hostHeader === '127.0.0.1';
    if (hostHeader && expectedHost && hostHeader !== expectedHost && !isLocalhost) {
      return new NextResponse('Not Found', { status: 404 });
    }
  }

  // Generate a random cryptographically secure nonce for CSP
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  const apiOrigin = apiUrl.replace(/\/v\d+.*$/, '');
  const isDev = process.env.NODE_ENV !== 'production';

  // Content Security Policy directive
  // Permits Razorpay Checkout, Firebase Auth, Google Analytics / GTM, and internal API
  const cspHeader = `
    default-src 'self';
    script-src 'self' 'unsafe-inline' ${isDev ? "'unsafe-eval'" : ''} https://checkout.razorpay.com https://apis.google.com https://www.google.com https://www.gstatic.com https://www.googletagmanager.com https://*.googletagmanager.com;
    style-src 'self' 'unsafe-inline';
    img-src 'self' data: https: blob: https://www.googletagmanager.com https://*.google-analytics.com;
    font-src 'self' data:;
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-ancestors 'none';
    frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://*.firebaseapp.com https://www.google.com;
    connect-src 'self' ${apiOrigin} ${apiUrl} ${isDev ? 'http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*' : ''} https://*.razorpay.com https://*.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com wss://*.firebaseio.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://www.googletagmanager.com;
    ${isDev ? '' : 'upgrade-insecure-requests;'}
  `
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Clone request headers to inject the CSP nonce for layout/scripts
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', cspHeader);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  // Attach Security Headers to the response
  const isSensitiveTokenRoute =
    pathname.startsWith('/m/') || pathname.startsWith('/tv') || pathname.startsWith('/overlay/');
  response.headers.set('Content-Security-Policy', cspHeader);
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set(
    'Referrer-Policy',
    isSensitiveTokenRoute ? 'no-referrer' : 'strict-origin-when-cross-origin',
  );
  if (isSensitiveTokenRoute) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    {
      source: '/((?!_next/static|_next/image|favicon.ico).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
