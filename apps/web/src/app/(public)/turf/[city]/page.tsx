import React from 'react';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Metadata } from 'next';
import { MapPin } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { getServerApiClient } from '@/lib/api/server';
import { VenueCard } from '@/components/discovery/VenueCard';
import { SportIcon } from '@/components/common/SportIcon';
import { JsonLd } from '@/components/common/JsonLd';

export const revalidate = 300; // 5 min ISR

const CITY_NAME_MAP: Record<string, string> = {
  bangalore: 'Bangalore',
  mumbai: 'Mumbai',
  delhi: 'Delhi NCR',
  hyderabad: 'Hyderabad',
  chennai: 'Chennai',
  pune: 'Pune',
  kolkata: 'Kolkata',
  ahmedabad: 'Ahmedabad',
};

const CITY_SPORTS = [
  { id: 'CRICKET', label: 'Box Cricket' },
  { id: 'FOOTBALL', label: 'Football' },
  { id: 'BADMINTON', label: 'Badminton' },
  { id: 'PICKLEBALL', label: 'Pickleball' },
  { id: 'TENNIS', label: 'Tennis' },
];

const MIN_INDEXABLE_VENUES = 3;

interface Props {
  params: Promise<{ city: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city } = await params;
  const cityName = CITY_NAME_MAP[city.toLowerCase()];
  if (!cityName) return { title: 'Turfs in India | Turf Host' };

  const client = getServerApiClient();
  let count = 0;
  try {
    const res = await client.venues.search({ city: cityName, status: 'LIVE', limit: 10 });
    const venues = Array.isArray(res) ? res : res?.data || [];
    count = venues.length;
  } catch {
    // ignore
  }

  const isIndexable = count >= MIN_INDEXABLE_VENUES;

  return {
    title: `Best Turfs in ${cityName} - Book Box Cricket, Football & Courts | Turf Host`,
    description: `Discover and instantly book verified sports turfs in ${cityName}. 10-minute slot locks, floodlit grounds, and zero hidden fees.`,
    alternates: {
      canonical: `https://turfhub.in/turf/${city.toLowerCase()}`,
    },
    robots: {
      index: isIndexable,
      follow: true,
    },
  };
}

export default async function CityTurfPage({ params }: Props) {
  const { city } = await params;
  const cityName = CITY_NAME_MAP[city.toLowerCase()];
  if (!cityName) notFound();

  const client = getServerApiClient();
  let venues: Array<Record<string, unknown>> = [];
  try {
    const res = await client.venues.search({ city: cityName, status: 'LIVE', limit: 24 });
    venues = Array.isArray(res) ? res : res?.data || [];
  } catch {
    // fallback
  }

  const jsonLdData = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `Sports Turfs in ${cityName}`,
    itemListElement: venues.map((v: Record<string, unknown>, index: number) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: v.name as string,
      url: `https://turfhub.in/venues/${v.slug as string}`,
    })),
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://turfhub.in' },
      {
        '@type': 'ListItem',
        position: 2,
        name: `Turf in ${cityName}`,
        item: `https://turfhub.in/turf/${city.toLowerCase()}`,
      },
    ],
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-7xl">
      <JsonLd data={jsonLdData} />
      <JsonLd data={breadcrumbLd} />

      {/* Breadcrumbs */}
      <nav className="text-xs text-muted-foreground mb-4 flex items-center gap-2">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <span>/</span>
        <span className="text-foreground font-medium">Turf in {cityName}</span>
      </nav>

      {/* Hero Header */}
      <div className="bg-card rounded-3xl border border-border p-6 sm:p-10 mb-8 space-y-4">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
          <MapPin className="w-3.5 h-3.5" />
          <span>{cityName}</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-foreground">
          Top Sports Grounds & Turfs in {cityName}
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground max-w-2xl">
          Compare player ratings, pricing, and amenities across verified cricket pitches, football
          turfs, and badminton courts in {cityName}.
        </p>

        {/* Sport Sub-links */}
        <div className="pt-2 flex flex-wrap gap-2">
          {CITY_SPORTS.map(s => (
            <Link
              key={s.id}
              href={`/turf/${city.toLowerCase()}/${s.label.toLowerCase().replace(/\s+/g, '-')}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-muted/60 hover:bg-muted text-xs font-semibold text-foreground transition-all"
            >
              <SportIcon sport={s.id} className="w-3.5 h-3.5" />
              <span>
                {s.label} in {cityName}
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* Venues Grid */}
      {venues.length === 0 ? (
        <div className="py-16 text-center bg-card rounded-2xl border border-border">
          <h3 className="text-lg font-bold text-foreground">No turfs listed in {cityName} yet</h3>
          <p className="text-sm text-muted-foreground mt-1 mb-4">
            We are actively onboarding new venues in {cityName}.
          </p>
          <Button asChild variant="outline">
            <Link href="/venues">Browse All Grounds</Link>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {venues.map((v: Record<string, unknown>) => (
            <VenueCard
              key={(v._id || v.id) as string}
              id={(v._id || v.id) as string}
              slug={v.slug as string}
              name={v.name as string}
              city={v.city as string}
              locality={
                (v.locality || (v.address as Record<string, unknown>)?.locality) as
                  string | undefined
              }
              coverImageUrl={((v.images as string[])?.[0] || v.coverImageUrl) as string | undefined}
              sports={(v.sports as string[]) || ['CRICKET', 'FOOTBALL']}
              averageRating={(v.averageRating as number) || 4.8}
              reviewCount={(v.reviewCount as number) || 10}
              startingPricePaise={(v.startingPricePaise as number) || 120000}
            />
          ))}
        </div>
      )}
    </div>
  );
}
