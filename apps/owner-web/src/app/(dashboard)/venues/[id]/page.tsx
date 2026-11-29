'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  ArrowLeft,
  MapPin,
  Clock,
  Layers,
  Sparkles,
  Pause,
  Play,
  Plus,
  CheckCircle2,
  Calendar,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { FormattedText } from '@/components/ui/FormattedText';
import { getBrowserApiClient } from '@/lib/api/browser';
import { formatPaise } from '@/lib/utils';
import { toast } from 'sonner';
import { VenueWhatsAppIntegration } from '@/components/venues/VenueWhatsAppIntegration';

export default function OwnerVenueDetailPage() {
  const params = useParams();
  const venueId = params.id as string;
  const router = useRouter();
  const client = getBrowserApiClient();

  // Fetch venue details
  const {
    data: venue,
    isLoading: isVenueLoading,
    refetch: refetchVenue,
  } = useQuery({
    queryKey: ['owner-venue-detail', venueId],
    queryFn: async () => {
      return await client.owner.getVenueById(venueId);
    },
    enabled: Boolean(venueId),
  });

  // Fetch venue grounds/courts
  const {
    data: grounds = [],
    isLoading: isGroundsLoading,
    refetch: refetchGrounds,
  } = useQuery({
    queryKey: ['owner-venue-grounds', venueId],
    queryFn: async () => {
      const res = await client.owner.getGrounds(venueId);
      return Array.isArray(res) ? res : res?.grounds || res?.data || [];
    },
    enabled: Boolean(venueId),
  });

  // Submit for review action
  const handleSubmitReview = async () => {
    try {
      await client.owner.submitVenueForReview(venueId);
      toast.success('Facility submitted for Admin review queue!');
      refetchVenue();
    } catch (err: any) {
      toast.error(err.message || 'Failed to submit venue for review.');
    }
  };

  // Pause action
  const handlePause = async () => {
    try {
      await client.owner.pauseVenue(venueId, { reason: 'Operator requested pause' });
      toast.warning('Venue is temporarily paused.');
      refetchVenue();
    } catch (err: any) {
      toast.error(err.message || 'Failed to pause venue.');
    }
  };

  // Resume action
  const handleResume = async () => {
    try {
      await client.owner.resumeVenue(venueId);
      toast.success('Venue resumed and live on marketplace!');
      refetchVenue();
    } catch (err: any) {
      toast.error(err.message || 'Failed to resume venue.');
    }
  };

  if (isVenueLoading) {
    return (
      <div className="py-20 flex justify-center">
        <Spinner size="lg" label="Loading venue details..." />
      </div>
    );
  }

  if (!venue) {
    return (
      <div className="py-12 text-center space-y-4">
        <p className="text-sm font-bold text-foreground">Venue not found.</p>
        <Link href="/venues">
          <Button variant="outline" size="sm">
            Back to Venues
          </Button>
        </Link>
      </div>
    );
  }

  const isLive = venue.status === 'LIVE';
  const isPending = venue.status === 'PENDING_REVIEW';
  const isDraft = venue.status === 'DRAFT';
  const isPaused = venue.status === 'PAUSED';

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-300">
      {/* Back button & Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <Link
            href="/venues"
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to My Turfs</span>
          </Link>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              {venue.name}
            </h1>
            <Badge
              variant={
                isLive ? 'success' : isPending ? 'warning' : isPaused ? 'destructive' : 'secondary'
              }
              className="text-xs uppercase font-bold"
            >
              {venue.status.replace('_', ' ')}
            </Badge>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1">
            <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>
              {venue.address?.line1 ? `${venue.address.line1}, ` : ''}
              {venue.address?.city}, {venue.address?.state} - {venue.address?.pincode}
            </span>
          </div>
        </div>

        {/* Operational State Actions */}
        <div className="flex items-center gap-2">
          {isDraft && (
            <Button
              onClick={handleSubmitReview}
              className="gap-2 font-bold bg-primary text-primary-foreground h-10 text-xs"
            >
              <Sparkles className="w-4 h-4" />
              <span>Submit for Admin Approval</span>
            </Button>
          )}

          {isLive && (
            <Button
              variant="outline"
              onClick={handlePause}
              className="gap-2 text-xs font-semibold text-destructive hover:bg-destructive/10 h-10"
            >
              <Pause className="w-4 h-4" />
              <span>Pause Venue</span>
            </Button>
          )}

          {isPaused && (
            <Button
              onClick={handleResume}
              className="gap-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white h-10"
            >
              <Play className="w-4 h-4" />
              <span>Resume Live</span>
            </Button>
          )}

          <Link href="/calendar">
            <Button variant="outline" className="gap-2 text-xs font-semibold h-10">
              <Calendar className="w-4 h-4" />
              <span>Slot Calendar</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Main Grid: Overview & Pitches */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Pitches / Courts */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-6 rounded-3xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                  <Layers className="w-5 h-5 text-primary" />
                  <span>Configured Pitches & Courts</span>
                </h2>
                <p className="text-xs text-muted-foreground">
                  Individual playing areas, dimensions, surface types, and operating hours.
                </p>
              </div>
            </div>

            {isGroundsLoading ? (
              <div className="py-8 flex justify-center">
                <Spinner size="md" label="Loading courts..." />
              </div>
            ) : grounds.length === 0 ? (
              <div className="p-8 text-center border-dashed border rounded-2xl space-y-2">
                <p className="text-xs text-muted-foreground">
                  No courts registered under this facility.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {grounds.map((g: any, idx: number) => (
                  <div
                    key={g._id || g.id || idx}
                    className="p-4 rounded-2xl bg-muted/30 border border-border flex items-center justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-foreground">{g.name}</span>
                        <Badge variant="outline" className="text-[10px] font-bold">
                          {g.sport}
                        </Badge>
                      </div>
                      <div className="text-xs text-muted-foreground flex items-center gap-3">
                        <span>{g.sizeLabel || 'Standard'}</span>
                        <span>•</span>
                        <span>{g.surface || 'Turf'}</span>
                        <span>•</span>
                        <span>Duration: {g.slotDurationMinutes || 60}m</span>
                      </div>
                    </div>

                    <div className="text-right">
                      <Badge variant="success" className="text-[10px] font-bold">
                        ACTIVE
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Dedicated WhatsApp & LoomiFlow Integration for this Turf */}
          <VenueWhatsAppIntegration venueId={venueId} venueName={venue.name} />

          {/* Description & Rules Card */}
          <Card className="p-6 rounded-3xl space-y-4">
            <h3 className="text-sm font-bold text-foreground">Facility Profile & Description</h3>
            <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line">
              <FormattedText text={venue.description} />
            </p>

            {venue.rules && venue.rules.length > 0 && (
              <div className="pt-2 border-t border-border space-y-2">
                <span className="text-xs font-bold text-foreground block">
                  Arena Guidelines & Rules
                </span>
                <ul className="list-disc list-inside text-xs text-muted-foreground space-y-1">
                  {venue.rules.map((r: string, idx: number) => (
                    <li key={idx}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        </div>

        {/* Right 1 Col: Photo Gallery & Contact Info */}
        <div className="space-y-6">
          <Card className="p-6 rounded-3xl space-y-4">
            <h3 className="text-sm font-bold text-foreground">Photography Gallery</h3>
            <div className="space-y-2">
              {venue.photos && venue.photos.length > 0 ? (
                venue.photos.map((p: string, idx: number) => (
                  <div
                    key={idx}
                    className="aspect-video rounded-xl overflow-hidden bg-muted border border-border"
                  >
                    <img
                      src={p}
                      alt={`Turf Photo ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ))
              ) : (
                <div className="aspect-video rounded-xl bg-muted flex items-center justify-center text-xs text-muted-foreground">
                  No photos uploaded
                </div>
              )}
            </div>
          </Card>

          <Card className="p-6 rounded-3xl space-y-3">
            <h3 className="text-sm font-bold text-foreground">Facility Contact</h3>
            <div className="text-xs space-y-1.5 text-muted-foreground">
              <div>
                <span className="font-semibold text-foreground block">Phone:</span>
                <span className="font-mono">{venue.contact}</span>
              </div>
              <div>
                <span className="font-semibold text-foreground block">Timezone:</span>
                <span>{venue.timezone || 'Asia/Kolkata'}</span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
