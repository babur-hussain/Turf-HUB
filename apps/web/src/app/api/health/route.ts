import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    service: 'turfhub-web',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
}
