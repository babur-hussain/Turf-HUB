import { ImageResponse } from 'next/og';
import { NextRequest } from 'next/server';

export const runtime = 'edge';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const title = searchParams.get('title') || 'Book Sports Grounds & Turfs in India';
    const subtitle = searchParams.get('subtitle') || 'Football · Cricket · Badminton · Pickleball';

    return new ImageResponse(
      (
        <div
          style={{
            height: '100%',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '60px 80px',
            backgroundColor: '#0a1e12', // Dark forest green background
            color: '#f8fafc',
            fontFamily: 'sans-serif',
          }}
        >
          {/* Top Logo and Badge */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <div
                style={{
                  height: '52px',
                  width: '52px',
                  borderRadius: '14px',
                  backgroundColor: '#15803d',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#ffffff',
                  fontSize: '28px',
                  fontWeight: 'bold',
                }}
              >
                ⚽
              </div>
              <span style={{ fontSize: '36px', fontWeight: 'bold', letterSpacing: '-1px' }}>
                TurfHub
              </span>
            </div>
            <div
              style={{
                padding: '8px 20px',
                borderRadius: '999px',
                backgroundColor: 'rgba(217, 119, 6, 0.2)',
                border: '1px solid #d97706',
                color: '#fbbf24',
                fontSize: '18px',
                fontWeight: '600',
              }}
            >
              Instant Slot Booking
            </div>
          </div>

          {/* Main Title */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <h1
              style={{
                fontSize: '60px',
                fontWeight: '800',
                lineHeight: '1.15',
                letterSpacing: '-1.5px',
                maxWidth: '900px',
                color: '#ffffff',
              }}
            >
              {title}
            </h1>
            <p style={{ fontSize: '24px', color: '#94a3b8', margin: 0 }}>
              {subtitle}
            </p>
          </div>

          {/* Bottom Footer */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderTop: '1px solid rgba(255, 255, 255, 0.15)',
              paddingTop: '24px',
              fontSize: '18px',
              color: '#64748b',
            }}
          >
            <span>turfhub.in</span>
            <span>Bengaluru · Mumbai · Delhi NCR · Hyderabad</span>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
      }
    );
  } catch {
    return new Response('Failed to generate OG image', { status: 500 });
  }
}
