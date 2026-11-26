import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Star, MapPin, Zap } from 'lucide-react';
import { MoneyText } from '@/components/common/MoneyText';
import { SportIcon } from '@/components/common/SportIcon';

export interface VenueCardProps {
  id: string;
  slug: string;
  name: string;
  city: string;
  locality?: string;
  coverImageUrl?: string;
  sports: string[];
  averageRating?: number;
  reviewCount?: number;
  startingPricePaise: number;
  distanceKm?: number;
}

export function VenueCard({
  slug,
  name,
  city,
  locality,
  coverImageUrl,
  sports,
  averageRating = 4.8,
  reviewCount = 0,
  startingPricePaise,
  distanceKm,
}: VenueCardProps) {
  const fallbackImage =
    'https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=800&auto=format&fit=crop&q=80';

  return (
    <Link
      href={`/venues/${slug}`}
      className="group block bg-card rounded-2xl border border-border overflow-hidden hover:shadow-lg hover:border-primary/50 transition-all duration-300"
    >
      {/* Cover Image */}
      <div className="relative aspect-[16/10] w-full bg-muted overflow-hidden">
        <Image
          src={coverImageUrl || fallbackImage}
          alt={name}
          fill
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          className="object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-60" />

        {/* Rating Badge */}
        {averageRating > 0 && (
          <div className="absolute top-3 right-3 bg-white/95 dark:bg-card/95 backdrop-blur-sm px-2.5 py-1 rounded-full flex items-center gap-1 shadow-sm">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
            <span className="text-xs font-bold text-foreground">
              {averageRating.toFixed(1)}
            </span>
            {reviewCount > 0 && (
              <span className="text-[10px] text-muted-foreground">({reviewCount})</span>
            )}
          </div>
        )}

        {/* Instant Book Tag */}
        <div className="absolute bottom-3 left-3 bg-emerald-600/90 text-white backdrop-blur-sm px-2 py-0.5 rounded-md flex items-center gap-1 text-[11px] font-semibold">
          <Zap className="w-3 h-3 fill-white" />
          <span>Instant Book</span>
        </div>
      </div>

      {/* Content */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold text-base text-foreground line-clamp-1 group-hover:text-primary transition-colors">
            {name}
          </h3>
        </div>

        {/* Location & Distance */}
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <div className="flex items-center gap-1 line-clamp-1">
            <MapPin className="w-3.5 h-3.5 shrink-0 text-muted-foreground/70" />
            <span>
              {locality ? `${locality}, ` : ''}
              {city}
            </span>
          </div>
          {distanceKm !== undefined && (
            <span className="font-medium text-primary shrink-0">
              {distanceKm < 1
                ? `${Math.round(distanceKm * 1000)}m away`
                : `${distanceKm.toFixed(1)} km away`}
            </span>
          )}
        </div>

        {/* Sports Chips */}
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {sports.slice(0, 3).map(sport => (
            <span
              key={sport}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-muted text-[11px] font-medium text-muted-foreground"
            >
              <SportIcon sport={sport} className="w-3 h-3" />
              <span>{sport}</span>
            </span>
          ))}
          {sports.length > 3 && (
            <span className="px-1.5 py-0.5 rounded-md bg-muted text-[10px] font-medium text-muted-foreground">
              +{sports.length - 3}
            </span>
          )}
        </div>

        {/* Price Row (Strict Rule: Player sees only total price in integer paise, no platform fee) */}
        <div className="pt-2 border-t border-border/60 flex items-center justify-between">
          <div className="text-xs text-muted-foreground">Starting from</div>
          <div className="text-right">
            <span className="text-base font-bold text-foreground">
              <MoneyText amountPaise={startingPricePaise} />
            </span>
            <span className="text-xs text-muted-foreground font-normal"> / hr</span>
          </div>
        </div>
      </div>
    </Link>
  );
}
