import React from 'react';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import Link from 'next/link';
import { getServerApiClient } from '@/lib/api/server';
import { VenueGallery } from '@/components/venue/VenueGallery';
import { VenueHeader } from '@/components/venue/VenueHeader';
import { VenueGrounds } from '@/components/venue/VenueGrounds';
import { VenueAmenities } from '@/components/venue/VenueAmenities';
import {
  CancellationPolicyView,
  type CancellationPolicy,
} from '@/components/venue/CancellationPolicyView';
import { VenueReviews } from '@/components/venue/VenueReviews';
import { VenueLiveMatchesSection } from '@/components/venue/VenueLiveMatchesSection';
import { AvailabilitySelector } from '@/components/venue/AvailabilitySelector';
import { StickyMobileBookingBar } from '@/components/venue/StickyMobileBookingBar';
import { JsonLd } from '@/components/common/JsonLd';
import { FormattedText } from '@/components/common/FormattedText';

export const revalidate = 60; // 60s ISR

interface Props {
  params: { slug: string } | Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolvedParams = await Promise.resolve(params);
  const slug = resolvedParams.slug;
  const client = getServerApiClient();

  try {
    const venue = await client.venues.getBySlug(slug);
    if (!venue || (venue.status && venue.status !== 'LIVE')) {
      return { title: 'Venue Not Found | Turf Host' };
    }

    const city = (venue.city as string) || (venue.address as { city?: string })?.city || 'India';
    const title = `${venue.name} - Book Turf in ${city} | Turf Host`;
    const description = `Book slots at ${venue.name} in ${city}. Real-time availability, floodlights, transparent cancellation, and instant confirmation.`;
    const image =
      (venue.images as string[])?.[0] ||
      (venue.photos as string[])?.[0] ||
      'https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=1200&auto=format&fit=crop&q=80';

    const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech';
    return {
      title,
      description,
      alternates: {
        canonical: `${siteUrl}/venues/${slug}`,
      },
      openGraph: {
        title,
        description,
        url: `${siteUrl}/venues/${slug}`,
        siteName: 'Turf Host',
        images: [{ url: image, width: 1200, height: 630, alt: (venue.name as string) || 'Venue' }],
      },
    };
  } catch {
    return { title: 'Venue | Turf Host' };
  }
}

export default async function VenueDetailsPage({ params }: Props) {
  const resolvedParams = await Promise.resolve(params);
  const slug = resolvedParams.slug;
  const client = getServerApiClient();

  let venue: Record<string, unknown> | null = null;
  try {
    venue = (await client.venues.getBySlug(slug)) as Record<string, unknown>;
  } catch {
    // 404
  }

  if (!venue || (venue.status && venue.status !== 'LIVE')) {
    notFound();
  }

  const startingPricePaise =
    (venue.startingPricePaise as number) ||
    (venue.pricing as { fromPricePaise?: number })?.fromPricePaise ||
    (venue.minPricePaise as number) ||
    120000;
  const venueId = (venue._id || venue.id) as string;

  const rawGrounds = (venue.grounds as Array<Record<string, unknown>>) || [];
  const grounds = rawGrounds.map((g: Record<string, unknown>) => ({
    id: (g._id || g.id) as string,
    name: g.name as string,
    sport: (g.sport as string) || 'CRICKET',
    surfaceType: (g.surfaceType as string) || (g.surface as string) || 'Artificial Grass',
    dimensions: (g.dimensions as string) || (g.sizeLabel as string) || '100ft x 60ft',
    maxPlayers: (g.maxPlayers as number) || (g.capacity as number) || 14,
    description: g.description as string | undefined,
  }));

  const venueImages = (venue.images as string[]) || (venue.photos as string[]) || [];
  const venueLocation = venue.location as { coordinates?: [number, number] } | undefined;
  const venueAddress = venue.address as
    | { line1?: string; locality?: string; city?: string; state?: string; pincode?: string }
    | undefined;
  const city = (venue.city as string) || venueAddress?.city || 'India';
  const locality =
    (venue.locality as string) || venueAddress?.locality || venueAddress?.line1 || '';
  const state = (venue.state as string) || venueAddress?.state || 'India';

  const ratingObj = venue.rating as { avg?: number; count?: number } | undefined;
  const averageRating = (venue.averageRating as number) || ratingObj?.avg || 4.8;
  const reviewCount = (venue.reviewCount as number) || ratingObj?.count || 0;

  const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech';
  const citySlug = encodeURIComponent(city.trim().toLowerCase().replace(/\s+/g, '-'));

  // Schema.org SportsActivityLocation structured data
  const jsonLdData = {
    '@context': 'https://schema.org',
    '@type': 'SportsActivityLocation',
    name: venue.name as string,
    description: (venue.description as string) || `Sports turf arena located in ${city}.`,
    url: `${siteUrl}/venues/${slug}`,
    image: venueImages,
    telephone: '+91-80-45678900',
    priceRange: '₹₹',
    address: {
      '@type': 'PostalAddress',
      streetAddress: venueAddress?.line1 || locality || '',
      addressLocality: city,
      addressRegion: state,
      postalCode: venueAddress?.pincode || '560001',
      addressCountry: 'IN',
    },
    geo: venueLocation?.coordinates
      ? {
          '@type': 'GeoCoordinates',
          latitude: venueLocation.coordinates[1],
          longitude: venueLocation.coordinates[0],
        }
      : undefined,
    aggregateRating: averageRating
      ? {
          '@type': 'AggregateRating',
          ratingValue: averageRating,
          reviewCount: reviewCount || 10,
        }
      : undefined,
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-6 max-w-7xl pb-24 md:pb-12 space-y-8">
      <JsonLd data={jsonLdData} />

      {/* Breadcrumbs */}
      <nav className="text-xs text-muted-foreground flex items-center gap-2">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <span>/</span>
        <Link href="/venues" className="hover:text-foreground">
          Venues
        </Link>
        <span>/</span>
        <Link href={`/turf/${citySlug}`} className="hover:text-foreground">
          {city}
        </Link>
        <span>/</span>
        <span className="text-foreground font-medium truncate">{venue.name as string}</span>
      </nav>

      {/* Photo Gallery */}
      <VenueGallery images={venueImages} venueName={venue.name as string} />

      {/* Venue Header */}
      <VenueHeader
        name={venue.name as string}
        city={city}
        locality={locality}
        fullAddress={venueAddress?.line1 ? `${venueAddress.line1}, ${city}` : undefined}
        averageRating={averageRating}
        reviewCount={reviewCount}
        operatingHours={(venue.operatingHours as string) || 'Open daily: 6:00 AM - 12:00 AM'}
        sports={(venue.sports as string[]) || ['CRICKET', 'FOOTBALL']}
      />

      {/* Main Grid: Details Left, Slot Picker Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Venue Info, Grounds, Amenities, Cancellation Policy, Reviews */}
        <div className="lg:col-span-7 space-y-8">
          {/* About / Description */}
          {Boolean(venue.description) && (
            <div className="space-y-2">
              <h3 className="text-lg font-bold text-foreground">About the Arena</h3>
              <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                <FormattedText text={venue.description as string} />
              </p>
            </div>
          )}

          {/* Grounds & Pitches */}
          <VenueGrounds grounds={grounds} />

          {/* Live & Recent Public Matches at this Arena */}
          <VenueLiveMatchesSection venueId={venueId} />

          {/* Amenities */}
          <VenueAmenities
            amenities={venue.amenities as string[] | Record<string, boolean> | undefined}
          />

          {/* Cancellation Policy */}
          <CancellationPolicyView
            policy={venue.cancellationPolicy as CancellationPolicy | undefined}
          />

          {/* Venue Rules & Etiquette */}
          <div className="p-5 rounded-2xl bg-card border border-border space-y-2">
            <h3 className="text-base font-bold text-foreground">Venue Rules & Guidelines</h3>
            <ul className="text-xs text-muted-foreground space-y-1.5 list-disc list-inside">
              <li>
                Flat studs or turf shoes only. Metal spikes are strictly prohibited on artificial
                turf.
              </li>
              <li>Please arrive 10-15 minutes prior to your booked slot to complete check-in.</li>
              <li>
                Smoking, alcohol, and consumption of food on the playing surface is not allowed.
              </li>
              <li>
                Booking slots cannot be extended beyond the paid duration if subsequent slots are
                reserved.
              </li>
            </ul>
          </div>

          {/* Reviews & Ratings Section */}
          <VenueReviews
            venueId={venueId}
            initialAverageRating={averageRating}
            initialReviewCount={reviewCount}
          />
        </div>

        {/* Right Column: Sticky Slot Selector */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
          <AvailabilitySelector
            venueId={venueId}
            grounds={grounds}
            timezone={(venue.timezone as string) || 'Asia/Kolkata'}
          />
        </div>
      </div>

      {/* Mobile Sticky Booking Bar */}
      <StickyMobileBookingBar startingPricePaise={startingPricePaise} />
    </div>
  );
}
