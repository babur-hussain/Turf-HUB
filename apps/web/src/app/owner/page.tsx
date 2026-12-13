'use client';

import React from 'react';
import Link from 'next/link';
import { Building2, ExternalLink, Plus, ShieldCheck, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { OwnerScoringStrip } from '@/components/owner/OwnerScoringStrip';

export default function OwnerPortalLaunchpadPage() {
  const ownerWebUrl = process.env.NEXT_PUBLIC_OWNER_WEB_URL || 'https://owner.turfhost.tech';

  return (
    <div className="space-y-6 sm:space-y-8 max-w-4xl mx-auto py-8">
      {/* Hero Dedicated Portal Announcement */}
      <Card className="p-8 sm:p-10 rounded-3xl bg-linear-to-r from-primary/10 via-primary/5 to-transparent border border-primary/20 space-y-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="bg-primary/10 text-primary border-primary/30 text-xs font-bold"
            >
              TurfHost Partner Suite
            </Badge>
            <span className="text-xs text-muted-foreground font-medium">Tenant Isolated</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
            Turf Owner & Management Console
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-xl">
            Manage venues, multi-ground pricing, live scoreboards, TV displays, and payouts from
            your dedicated partner workspace.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {process.env.NEXT_PUBLIC_OWNER_WEB_URL ? (
            <a href={ownerWebUrl} target="_blank" rel="noopener noreferrer">
              <Button
                size="lg"
                className="gap-2 font-bold bg-primary text-primary-foreground shadow-md hover:bg-primary/90 h-12 text-sm px-6"
              >
                <Trophy className="w-5 h-5 stroke-[2.5]" />
                <span>Open Owner Portal</span>
                <ExternalLink className="w-4 h-4 ml-1" />
              </Button>
            </a>
          ) : (
            <Link href="/owner/venues">
              <Button
                size="lg"
                className="gap-2 font-bold bg-primary text-primary-foreground shadow-md hover:bg-primary/90 h-12 text-sm px-6"
              >
                <Trophy className="w-5 h-5 stroke-[2.5]" />
                <span>Manage My Venues</span>
              </Button>
            </Link>
          )}
          <Link href="/owner/venues/new">
            <Button size="lg" variant="outline" className="gap-2 font-bold h-12 text-sm px-6">
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Register New Turf</span>
            </Button>
          </Link>
        </div>
      </Card>

      {/* Live Scoring & Bookings Strip */}
      <OwnerScoringStrip />

      {/* Feature Pillars of Dedicated Owner Web */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Card className="p-6 rounded-2xl border border-border space-y-2">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-3">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-sm text-foreground">Strict Tenant Isolation</h3>
          <p className="text-xs text-muted-foreground">
            Each turf operator can strictly only query, view, and modify facilities, pitches, and
            ledger transactions belonging to their own tenant context.
          </p>
        </Card>

        <Card className="p-6 rounded-2xl border border-border space-y-2">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-3">
            <Building2 className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-sm text-foreground">5-Step Turf Registration</h3>
          <p className="text-xs text-muted-foreground">
            Branding, HTML5 GPS auto-detect, multi-court pitches, integer paise slot pricing, photo
            gallery validation, and direct submission to the admin queue.
          </p>
        </Card>

        <Card className="p-6 rounded-2xl border border-border space-y-2">
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-3">
            <Plus className="w-5 h-5" />
          </div>
          <h3 className="font-bold text-sm text-foreground">Walk-in Player Desk</h3>
          <p className="text-xs text-muted-foreground">
            Immediate cash/UPI reservation entry, real-time court schedule blocking, and transparent
            Razorpay Route T+1 bank payouts.
          </p>
        </Card>
      </div>
    </div>
  );
}
