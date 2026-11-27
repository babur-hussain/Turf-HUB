import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  // Extract client IP from headers
  const forwarded = req.headers.get('x-forwarded-for');
  const realIp = req.headers.get('x-real-ip');
  const clientIp = forwarded?.split(',')[0]?.trim() || realIp || '';

  const isLocalOrPrivate =
    !clientIp ||
    clientIp === '127.0.0.1' ||
    clientIp === '::1' ||
    clientIp.startsWith('192.168.') ||
    clientIp.startsWith('10.');

  try {
    const targetUrl = isLocalOrPrivate ? 'https://ipwho.is' : `https://ipwho.is/${clientIp}`;
    const ipRes = await fetch(targetUrl, { cache: 'no-store' });

    if (ipRes.ok) {
      const data = await ipRes.json();
      if (data.success && data.city) {
        return NextResponse.json({
          city: data.city,
          state: data.region,
          country: data.country || 'India',
          latitude: data.latitude,
          longitude: data.longitude,
          source: 'ip',
        });
      }
    }
  } catch {
    // fallback
  }

  // Fallback
  return NextResponse.json({
    city: 'Betul',
    state: 'Madhya Pradesh',
    country: 'India',
    source: 'fallback',
  });
}
