import type { Metadata } from 'next';
import { Inter, Noto_Sans_Devanagari } from 'next/font/google';
import { AppProviders } from '@/components/providers/AppProviders';
import { ConsentBanner } from '@/components/common/ConsentBanner';
import { JsonLd } from '@/components/common/JsonLd';
import '@/styles/globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  variable: '--font-devanagari',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'Turf Host - Book Sports Grounds & Turfs in India',
    template: '%s | Turf Host',
  },
  description:
    'Discover and book football, cricket, badminton, and pickleball sports grounds across India with instant confirmation.',
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech'),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${notoDevanagari.variable}`}
    >
      <body className="min-h-screen bg-background font-sans text-foreground antialiased selection:bg-primary/20 selection:text-primary">
        {/* Skip to Main Content link for WCAG 2.1 AA keyboard accessibility */}
        <a href="#main-content" className="skip-to-content">
          Skip to main content
        </a>
        <AppProviders>
          {children}
          <ConsentBanner />
        </AppProviders>
        <JsonLd />
      </body>
    </html>
  );
}
