import React from 'react';
import Link from 'next/link';
import { VenueCard, VenueCardProps } from './VenueCard';

export interface VenueRailProps {
  title: string;
  subtitle?: string;
  viewAllHref?: string;
  venues: VenueCardProps[];
}

export function VenueRail({ title, subtitle, viewAllHref, venues }: VenueRailProps) {
  if (!venues || venues.length === 0) return null;

  return (
    <section className="py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">{title}</h2>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {viewAllHref && (
          <Link
            href={viewAllHref}
            className="text-sm font-semibold text-primary hover:underline"
          >
            See all →
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
        {venues.map(venue => (
          <VenueCard key={venue.id} {...venue} />
        ))}
      </div>
    </section>
  );
}
