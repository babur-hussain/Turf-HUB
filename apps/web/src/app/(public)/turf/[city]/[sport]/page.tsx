import React from 'react';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Metadata } from 'next';
import { getServerApiClient } from '@/lib/api/server';
import { VenueCard } from '@/components/discovery/VenueCard';
import { SportIcon } from '@/components/common/SportIcon';
import { JsonLd } from '@/components/common/JsonLd';

export const revalidate = 300; // 5 min ISR

const SITE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech';

const CITY_NAME_MAP: Record<string, string> = {
  bangalore: 'Bangalore',
  mumbai: 'Mumbai',
  delhi: 'Delhi NCR',
  'delhi-ncr': 'Delhi NCR',
  hyderabad: 'Hyderabad',
  chennai: 'Chennai',
  pune: 'Pune',
  kolkata: 'Kolkata',
  ahmedabad: 'Ahmedabad',
};

function resolveCityName(rawSlug: string): string | null {
  const decoded = decodeURIComponent(rawSlug).trim().toLowerCase();
  if (!decoded || decoded.length > 60 || !/^[a-z0-9\s-]+$/i.test(decoded)) {
    return null;
  }
  const normalizedKey = decoded.replace(/\s+/g, '-');
  if (CITY_NAME_MAP[normalizedKey]) return CITY_NAME_MAP[normalizedKey];
  if (CITY_NAME_MAP[decoded]) return CITY_NAME_MAP[decoded];
  return decoded
    .split(/[\s-]+/)
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const SPORT_SLUG_MAP: Record<string, { id: string; label: string }> = {
  cricket: { id: 'CRICKET', label: 'Cricket' },
  'box-cricket': { id: 'CRICKET', label: 'Box Cricket' },
  football: { id: 'FOOTBALL', label: 'Football' },
  badminton: { id: 'BADMINTON', label: 'Badminton' },
  tennis: { id: 'TENNIS', label: 'Tennis' },
  padel: { id: 'PADEL', label: 'Padel' },
  'table-tennis': { id: 'TABLE_TENNIS', label: 'Table Tennis' },
  pickleball: { id: 'PICKLEBALL', label: 'Pickleball' },
  basketball: { id: 'BASKETBALL', label: 'Basketball' },
  volleyball: { id: 'VOLLEYBALL', label: 'Volleyball' },
  kabaddi: { id: 'KABADDI', label: 'Kabaddi' },
  hockey: { id: 'HOCKEY', label: 'Hockey' },
};

const MIN_INDEXABLE_VENUES = 3;

interface Props {
  params: Promise<{ city: string; sport: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city, sport } = await params;
  const cityName = resolveCityName(city);
  const sportMeta = SPORT_SLUG_MAP[sport.toLowerCase()];
  if (!cityName || !sportMeta) return { title: 'Turfs | Turf Host' };

  const client = getServerApiClient();
  let count = 0;
  try {
    const res = await client.venues.search({
      city: cityName,
      sport: sportMeta.id,
      status: 'LIVE',
      limit: 10,
    });
    const venues = Array.isArray(res) ? res : res?.data || [];
    count = venues.length;
  } catch {
    // ignore
  }

  const isIndexable = count >= MIN_INDEXABLE_VENUES;

  return {
    title: `Best ${sportMeta.label} Turfs in ${cityName} - Real-time Slots | Turf Host`,
    description: `Book top-rated ${sportMeta.label} turfs in ${cityName}. Instant slot confirmation, verified surfaces, floodlights, and zero hidden fees.`,
    alternates: {
      canonical: `${SITE_URL}/turf/${city.toLowerCase()}/${sport.toLowerCase()}`,
    },
    robots: {
      index: isIndexable,
      follow: true,
    },
  };
}

export default async function CitySportTurfPage({ params }: Props) {
  const { city, sport } = await params;
  const cityName = resolveCityName(city);
  const sportMeta = SPORT_SLUG_MAP[sport.toLowerCase()];
  if (!cityName || !sportMeta) notFound();

  const client = getServerApiClient();
  let venues: Array<Record<string, unknown>> = [];
  try {
    const res = await client.venues.search({
      city: cityName,
      sport: sportMeta.id,
      status: 'LIVE',
      limit: 24,
    });
    venues = Array.isArray(res) ? res : res?.data || [];
  } catch {
    // fallback
  }

  const jsonLdData = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${sportMeta.label} Turfs in ${cityName}`,
    itemListElement: venues.map((v: Record<string, unknown>, index: number) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: v.name as string,
      url: `${SITE_URL}/venues/${v.slug as string}`,
    })),
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      {
        '@type': 'ListItem',
        position: 2,
        name: `Turf in ${cityName}`,
        item: `${SITE_URL}/turf/${city.toLowerCase()}`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: sportMeta.label,
        item: `${SITE_URL}/turf/${city.toLowerCase()}/${sport.toLowerCase()}`,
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
        <Link href={`/turf/${city.toLowerCase()}`} className="hover:text-foreground">
          Turf in {cityName}
        </Link>
        <span>/</span>
        <span className="text-foreground font-medium">{sportMeta.label}</span>
      </nav>

      {/* Hero Header */}
      <div className="bg-card rounded-3xl border border-border p-6 sm:p-10 mb-8 space-y-4">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
          <SportIcon sport={sportMeta.id} className="w-3.5 h-3.5" />
          <span>
            {sportMeta.label} in {cityName}
          </span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-foreground">
          {sportMeta.label} Turfs & Grounds in {cityName}
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground max-w-2xl">
          Discover verified {sportMeta.label.toLowerCase()} facilities in {cityName}. Filter by
          price, floodlighting, and pitch quality.
        </p>
      </div>

      {/* Venues Grid */}
      {venues.length === 0 ? (
        <div className="py-16 text-center bg-card rounded-2xl border border-border">
          <h3 className="text-lg font-bold text-foreground">
            No {sportMeta.label.toLowerCase()} turfs found in {cityName}
          </h3>
          <p className="text-sm text-muted-foreground mt-1 mb-4">
            Try checking other sports or all turfs in {cityName}.
          </p>
          <div className="flex justify-center gap-3">
            <Link
              href={`/turf/${city.toLowerCase()}`}
              className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
            >
              All {cityName} Turfs
            </Link>
            <Link
              href="/venues"
              className="px-4 py-2 rounded-xl bg-muted text-muted-foreground text-xs font-semibold"
            >
              All Grounds
            </Link>
          </div>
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
              sports={(v.sports as string[]) || [sportMeta.id]}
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
