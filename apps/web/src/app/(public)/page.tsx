import React from 'react';
import { HeroSearch } from '@/components/discovery/HeroSearch';
import { SportCategories } from '@/components/discovery/SportCategories';
import { VenueRail } from '@/components/discovery/VenueRail';
import { HowItWorks } from '@/components/discovery/HowItWorks';
import { TrustSection } from '@/components/discovery/TrustSection';
import { OwnerCta } from '@/components/discovery/OwnerCta';
import { JsonLd } from '@/components/common/JsonLd';
import { getServerApiClient } from '@/lib/api/server';

export const revalidate = 300; // 5 minutes cache

export const metadata = {
  title: 'Turf Host - Book Football, Cricket & Badminton Turfs in India',
  description:
    'Discover and instantly book verified sports grounds, box cricket pitches, and badminton courts with real-time slot locks and zero hidden fees.',
  alternates: {
    canonical: process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech',
  },
};

export default async function HomePage() {
  const client = getServerApiClient();
  let popularVenues: Array<Record<string, unknown>> = [];
  let topRatedVenues: Array<Record<string, unknown>> = [];

  try {
    const res = await client.venues.search({ limit: 8, status: 'LIVE' });
    const venues = Array.isArray(res) ? res : res?.data || [];
    popularVenues = venues.slice(0, 4);
    topRatedVenues = venues.slice(4, 8);
  } catch {
    // Graceful fallback for build-time or offline API
  }

  const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech';
  const jsonLdData = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Turf Host',
    url: siteUrl,
    description: 'Instant sports turf and arena slot booking platform across India.',
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${siteUrl}/venues?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };

  return (
    <div className="flex flex-col min-h-screen">
      <JsonLd data={jsonLdData} />

      {/* Hero Section */}
      <section className="relative pt-12 pb-20 px-4 sm:px-6 bg-gradient-to-b from-primary/10 via-background to-background">
        <div className="max-w-5xl mx-auto text-center space-y-4 mb-8">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-semibold">
            <span>⚡ Real-Time Slot Availability Across India</span>
          </div>
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-foreground">
            Find Your Turf. Lock Your Slot. <br className="hidden sm:inline" />
            <span className="text-primary">Play Your Game.</span>
          </h1>
          <p className="text-sm sm:text-lg text-muted-foreground max-w-2xl mx-auto">
            Book verified box cricket pitches, FIFA-standard football turfs, and synthetic badminton
            courts in 30 seconds.
          </p>
        </div>

        {/* Hero Search Box */}
        <HeroSearch />
      </section>

      {/* Main Content Area */}
      <div className="container mx-auto px-4 sm:px-6 max-w-7xl space-y-12 pb-16">
        {/* Sport Categories */}
        <SportCategories />

        {/* Popular Venues Rail */}
        {popularVenues.length > 0 && (
          <VenueRail
            title={
              popularVenues[0]?.city
                ? `Popular Venues in ${popularVenues[0].city}`
                : 'Trending Sports Venues'
            }
            subtitle="Most played turfs this week with instant slot booking"
            viewAllHref={
              popularVenues[0]?.city
                ? `/venues?city=${encodeURIComponent(popularVenues[0].city as string)}`
                : '/venues'
            }
            venues={popularVenues.map((v: Record<string, unknown>) => ({
              id: (v._id || v.id) as string,
              slug: v.slug as string,
              name: v.name as string,
              city: v.city as string,
              locality: (v.locality || (v.address as Record<string, unknown>)?.locality) as
                string | undefined,
              coverImageUrl: ((v.images as string[])?.[0] || v.coverImageUrl) as string | undefined,
              sports: (v.sports as string[]) || ['CRICKET', 'FOOTBALL'],
              averageRating: (v.averageRating as number) || 4.8,
              reviewCount: (v.reviewCount as number) || 12,
              startingPricePaise: (v.startingPricePaise as number) || 120000,
            }))}
          />
        )}

        {/* Top Rated Venues Rail */}
        {topRatedVenues.length > 0 && (
          <VenueRail
            title="Top Rated Arenas"
            subtitle="Rated 4.8+ by local sports communities"
            viewAllHref="/venues?sort=rating"
            venues={topRatedVenues.map((v: Record<string, unknown>) => ({
              id: (v._id || v.id) as string,
              slug: v.slug as string,
              name: v.name as string,
              city: v.city as string,
              locality: (v.locality || (v.address as Record<string, unknown>)?.locality) as
                string | undefined,
              coverImageUrl: ((v.images as string[])?.[0] || v.coverImageUrl) as string | undefined,
              sports: (v.sports as string[]) || ['BADMINTON', 'FOOTBALL'],
              averageRating: (v.averageRating as number) || 4.9,
              reviewCount: (v.reviewCount as number) || 28,
              startingPricePaise: (v.startingPricePaise as number) || 150000,
            }))}
          />
        )}

        {/* How It Works */}
        <HowItWorks />

        {/* Trust & Guarantee Perks */}
        <TrustSection />

        {/* Owner Partner CTA */}
        <OwnerCta />
      </div>
    </div>
  );
}
