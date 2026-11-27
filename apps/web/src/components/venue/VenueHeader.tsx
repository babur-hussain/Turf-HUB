'use client';

import React from 'react';
import { Star, MapPin, ExternalLink, Share2, Clock, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { SportIcon } from '@/components/common/SportIcon';
import { toast } from 'sonner';

export interface VenueHeaderProps {
  name: string;
  city: string;
  locality?: string;
  fullAddress?: string;
  averageRating?: number;
  reviewCount?: number;
  operatingHours?: string;
  sports: string[];
}

export function VenueHeader({
  name,
  city,
  locality,
  fullAddress,
  averageRating = 4.8,
  reviewCount = 0,
  operatingHours = 'Open daily: 6:00 AM - 12:00 AM',
  sports,
}: VenueHeaderProps) {
  const directionsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${name}, ${locality || ''}, ${city}`,
  )}`;

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `${name} | Turf Host`,
          text: `Book slots at ${name} on Turf Host with instant confirmation!`,
          url: window.location.href,
        });
      } catch {
        // user canceled
      }
    } else {
      await navigator.clipboard.writeText(window.location.href);
      toast.success('Link copied to clipboard!');
    }
  };

  const scrollToReviews = () => {
    const el = document.getElementById('venue-reviews-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="space-y-4 pt-2">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        {/* Title and Badges */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Verified Arena</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground text-xs font-semibold">
              <Clock className="w-3.5 h-3.5" />
              <span>{operatingHours}</span>
            </span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-foreground">
            {name}
          </h1>

          {/* Rating and Address */}
          <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-muted-foreground">
            {averageRating > 0 && (
              <button
                type="button"
                onClick={scrollToReviews}
                className="inline-flex items-center gap-1.5 font-bold text-foreground hover:text-primary transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-lg">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  <span>{averageRating.toFixed(1)}</span>
                </div>
                <span className="underline decoration-muted-foreground/40">
                  ({reviewCount} reviews)
                </span>
              </button>
            )}

            <span>•</span>

            <div className="flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-primary shrink-0" />
              <span>{fullAddress || `${locality ? `${locality}, ` : ''}${city}`}</span>
            </div>

            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary font-semibold hover:underline"
            >
              <span>Get Directions</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {/* Share Button */}
        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleShare}
            className="text-xs font-semibold rounded-xl"
          >
            <Share2 className="w-3.5 h-3.5 mr-1.5" />
            Share
          </Button>
        </div>
      </div>

      {/* Sports Chips */}
      <div className="flex flex-wrap gap-2 pt-1 border-t border-border/60">
        {sports.map(s => (
          <span
            key={s}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-card border border-border text-xs font-semibold text-foreground shadow-xs"
          >
            <SportIcon sport={s} className="w-3.5 h-3.5 text-primary" />
            <span>{s}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
