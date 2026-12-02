import React from 'react';
import Link from 'next/link';
import { SportIcon } from '@/components/common/SportIcon';

const POPULAR_SPORTS = [
  {
    id: 'CRICKET',
    name: 'Box Cricket',
    desc: 'Turf pitches with floodlights',
    count: '140+ turfs',
  },
  {
    id: 'FOOTBALL',
    name: 'Football (5v5 & 7v7)',
    desc: 'FIFA-grade artificial grass',
    count: '180+ grounds',
  },
  {
    id: 'BADMINTON',
    name: 'Badminton',
    desc: 'BWF synthetic & wooden courts',
    count: '90+ courts',
  },
  { id: 'PICKLEBALL', name: 'Pickleball', desc: 'Fast-growing paddle sport', count: '45+ courts' },
  { id: 'TENNIS', name: 'Lawn Tennis', desc: 'Clay and hard courts', count: '30+ courts' },
  { id: 'PADEL', name: 'Padel', desc: 'Glass-walled doubles courts', count: '20+ courts' },
  {
    id: 'TABLE_TENNIS',
    name: 'Table Tennis',
    desc: 'ITTF indoor tournament tables',
    count: '35+ halls',
  },
  { id: 'BASKETBALL', name: 'Basketball', desc: 'FIBA 5v5 & 3x3 courts', count: '25+ courts' },
  {
    id: 'VOLLEYBALL',
    name: 'Volleyball',
    desc: 'FIVB sand & synthetic courts',
    count: '20+ courts',
  },
  { id: 'KABADDI', name: 'Kabaddi', desc: 'PKL-grade competition mats', count: '15+ mats' },
  { id: 'HOCKEY', name: 'Hockey', desc: 'FIH synthetic & 5s turfs', count: '12+ pitches' },
];

export function SportCategories() {
  return (
    <section className="py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-foreground">Explore by Sport</h2>
          <p className="text-sm text-muted-foreground">
            Book certified turfs, courts, and pitches near you
          </p>
        </div>
        <Link
          href="/venues"
          className="text-sm font-semibold text-primary hover:underline hidden sm:block"
        >
          View all sports →
        </Link>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {POPULAR_SPORTS.map(sport => (
          <Link
            key={sport.id}
            href={`/venues?sport=${sport.id}`}
            className="group flex flex-col items-center text-center p-4 rounded-2xl bg-card border border-border hover:border-primary/50 hover:shadow-md transition-all duration-200"
          >
            <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
              <SportIcon sport={sport.id} className="w-6 h-6" />
            </div>
            <h3 className="font-semibold text-sm text-foreground mb-1 group-hover:text-primary transition-colors">
              {sport.name}
            </h3>
            <span className="text-[11px] text-muted-foreground font-medium">{sport.count}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
