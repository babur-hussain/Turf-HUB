'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Plus,
  Calendar,
  DollarSign,
  TrendingUp,
  Clock,
  MapPin,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';
import { getBrowserApiClient } from '@/lib/api/browser';
import { useOwnerAuth } from '@/lib/auth/auth-context';
import { formatPaise } from '@/lib/utils';

export default function OwnerDashboardPage() {
  const client = getBrowserApiClient();
  const { user, activeTenantId } = useOwnerAuth();

  // Query 1: Owner's Own Venues (Strict Tenant Scope)
  const { data: venues = [], isLoading: isVenuesLoading } = useQuery({
    queryKey: ['owner-venues-overview', activeTenantId],
    queryFn: async () => {
      const res = await client.owner.getVenues();
      return Array.isArray(res) ? res : res?.data || res?.venues || [];
    },
    enabled: !!activeTenantId && !!user,
  });

  // Query 2: Owner's Bookings
  const { data: bookings = [], isLoading: isBookingsLoading } = useQuery({
    queryKey: ['owner-bookings-overview', activeTenantId],
    queryFn: async () => {
      try {
        const res = await client.owner.getBookings();
        return Array.isArray(res) ? res : res?.data || res?.bookings || [];
      } catch {
        return [];
      }
    },
    enabled: !!activeTenantId && !!user,
  });

  // KPI Calculations
  const liveCount = venues.filter((v: any) => v.status === 'LIVE').length;
  const reviewCount = venues.filter((v: any) => v.status === 'PENDING_REVIEW').length;
  const draftCount = venues.filter((v: any) => v.status === 'DRAFT').length;

  // Total Gross Volume from Confirmed Bookings (stored strictly as integer paise!)
  const totalRevenuePaise = bookings
    .filter((b: any) => b.status === 'CONFIRMED' || b.status === 'COMPLETED')
    .reduce((sum: number, b: any) => sum + (b.totalPaise || b.amountPaise || 0), 0);

  const isLoading = isVenuesLoading || isBookingsLoading;

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-300">
      {/* Top Banner & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-linear-to-r from-primary/10 via-primary/5 to-transparent p-6 rounded-3xl border border-primary/20">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 text-xs font-bold">
              Facility Operator Suite
            </Badge>
            <span className="text-xs text-muted-foreground font-medium">Tenant-Isolated Architecture</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Sports Ground Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-xl">
            Register new sporting venues, supervise court schedules, accept walk-in players, and track automated bank settlements.
          </p>
        </div>

        {/* PRIMARY REGISTER TURF BUTTON */}
        <div className="flex items-center gap-3 shrink-0">
          <Link href="/venues/new">
            <Button size="lg" className="gap-2 font-bold bg-primary text-primary-foreground shadow-md hover:bg-primary/90 h-12 text-sm px-6">
              <Plus className="w-5 h-5 stroke-[2.5]" />
              <span>Register New Turf</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI METRIC CARDS */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Turfs Card */}
        <Card className="p-5 rounded-2xl relative overflow-hidden group hover:border-primary/50 transition-all">
          <div className="flex items-center justify-between text-muted-foreground mb-3">
            <span className="text-xs font-bold uppercase tracking-wider">Your Turfs</span>
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-foreground">{venues.length}</div>
          <div className="mt-2 text-xs text-muted-foreground flex items-center gap-1.5">
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">{liveCount} Live</span>
            <span>•</span>
            <span>{reviewCount} in Moderation</span>
          </div>
        </Card>

        {/* Live on Marketplace */}
        <Card className="p-5 rounded-2xl relative overflow-hidden group hover:border-emerald-500/50 transition-all">
          <div className="flex items-center justify-between text-muted-foreground mb-3">
            <span className="text-xs font-bold uppercase tracking-wider">Marketplace Active</span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">{liveCount}</div>
          <p className="mt-2 text-xs text-muted-foreground">Bookable by verified players</p>
        </Card>

        {/* Total Bookings */}
        <Card className="p-5 rounded-2xl relative overflow-hidden group hover:border-accent/50 transition-all">
          <div className="flex items-center justify-between text-muted-foreground mb-3">
            <span className="text-xs font-bold uppercase tracking-wider">Confirmed Bookings</span>
            <div className="p-2 rounded-xl bg-accent/10 text-accent">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-foreground">{bookings.length}</div>
          <p className="mt-2 text-xs text-muted-foreground">Online & Walk-in entries</p>
        </Card>

        {/* Total Gross Volume */}
        <Card className="p-5 rounded-2xl relative overflow-hidden group hover:border-primary/50 transition-all">
          <div className="flex items-center justify-between text-muted-foreground mb-3">
            <span className="text-xs font-bold uppercase tracking-wider">Gross Revenue</span>
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black text-foreground">
            {formatPaise(totalRevenuePaise)}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Net of statutory 2.5% fee</p>
        </Card>
      </div>

      {/* RECENT TURFS SECTION */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-foreground">My Sports Facilities</h2>
            <p className="text-xs text-muted-foreground">
              Facilities configured for your tenant. You only see and manage your own venues.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/venues">
              <Button variant="outline" size="sm" className="gap-1 text-xs font-semibold">
                <span>View All ({venues.length})</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
            <Link href="/venues/new">
              <Button size="sm" className="gap-1.5 text-xs font-bold bg-primary text-primary-foreground">
                <Plus className="w-3.5 h-3.5" />
                <span>New Turf</span>
              </Button>
            </Link>
          </div>
        </div>

        {isLoading ? (
          <div className="p-12 flex justify-center items-center">
            <Spinner label="Loading your venues..." />
          </div>
        ) : venues.length === 0 ? (
          /* Empty State */
          <Card className="p-8 sm:p-12 text-center rounded-3xl border-dashed border-2 border-border/80 flex flex-col items-center justify-center space-y-4">
            <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center">
              <Building2 className="w-8 h-8" />
            </div>
            <div className="space-y-1 max-w-md">
              <h3 className="text-base font-bold text-foreground">No Sports Turfs Registered Yet</h3>
              <p className="text-xs text-muted-foreground">
                Start listing your sports arena, box cricket court, or football turf. Configure dimensions, surfaces, pricing, and get approved to receive bookings.
              </p>
            </div>
            <Link href="/venues/new">
              <Button className="gap-2 font-bold bg-primary text-primary-foreground shadow-md text-xs h-11 px-6">
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>Register Your First Turf</span>
              </Button>
            </Link>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {venues.slice(0, 3).map((venue: any) => {
              const photo = venue.photos?.[0] || 'https://images.unsplash.com/photo-1574629810360-7efbbe195018';
              const isLive = venue.status === 'LIVE';
              const isPending = venue.status === 'PENDING_REVIEW';

              return (
                <Card
                  key={venue._id || venue.id}
                  className="rounded-2xl overflow-hidden border border-border group hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div className="relative aspect-video w-full bg-muted overflow-hidden">
                    <img
                      src={photo}
                      alt={venue.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute top-3 right-3">
                      <Badge
                        variant={isLive ? 'success' : isPending ? 'warning' : 'secondary'}
                        className="font-bold text-[10px] shadow-sm uppercase tracking-wide"
                      >
                        {venue.status.replace('_', ' ')}
                      </Badge>
                    </div>
                  </div>

                  <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <h4 className="font-bold text-sm text-foreground line-clamp-1 group-hover:text-primary transition-colors">
                        {venue.name}
                      </h4>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="truncate">
                          {venue.address?.city || 'Bhopal'}, {venue.address?.state || 'Madhya Pradesh'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-border text-xs">
                      <div>
                        <span className="text-[10px] text-muted-foreground block font-medium">Pricing</span>
                        <span className="font-bold text-foreground">
                          {venue.minPricePaise ? `${formatPaise(venue.minPricePaise)}/hr` : '₹800/hr'}
                        </span>
                      </div>
                      <Link href={`/venues/${venue._id || venue.id}`}>
                        <Button variant="outline" size="sm" className="h-8 text-xs font-semibold">
                          <span>Manage</span>
                          <ArrowRight className="w-3 h-3 ml-1" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* QUICK ONBOARDING CALLOUT */}
      <Card className="p-6 rounded-3xl bg-linear-to-r from-muted/50 to-muted/20 border border-border flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div className="space-y-0.5">
            <h3 className="font-bold text-sm text-foreground">Direct Bank Payouts & Settlement</h3>
            <p className="text-xs text-muted-foreground">
              Link your entity bank account via Razorpay Route for T+1 automated payouts at 2.5% statutory commission.
            </p>
          </div>
        </div>
        <Link href="/onboarding" className="shrink-0 w-full sm:w-auto">
          <Button variant="outline" className="w-full sm:w-auto text-xs font-bold gap-1.5">
            <span>Check KYC Status</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </Link>
      </Card>
    </div>
  );
}
