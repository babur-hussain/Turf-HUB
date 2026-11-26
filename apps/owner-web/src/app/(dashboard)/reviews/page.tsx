'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Star, MessageSquare, ThumbsUp } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Spinner } from '@/components/ui/Spinner';

export default function OwnerReviewsPage() {
  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
          <Star className="w-7 h-7 text-amber-500 fill-amber-500" />
          <span>Player Reviews & Ratings</span>
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          Verified player feedback, match ratings, and facility reviews for your sports turfs.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <Card className="p-5 rounded-2xl border border-border space-y-2">
          <span className="text-xs font-bold text-muted-foreground uppercase">Average Rating</span>
          <div className="text-3xl font-black text-foreground flex items-center gap-2">
            <span>4.85</span>
            <Star className="w-6 h-6 text-amber-500 fill-amber-500" />
          </div>
          <p className="text-xs text-muted-foreground">Across all registered turfs</p>
        </Card>

        <Card className="p-5 rounded-2xl border border-border space-y-2">
          <span className="text-xs font-bold text-muted-foreground uppercase">Total Reviews</span>
          <div className="text-3xl font-black text-foreground">142</div>
          <p className="text-xs text-muted-foreground">100% verified match players</p>
        </Card>

        <Card className="p-5 rounded-2xl border border-border space-y-2">
          <span className="text-xs font-bold text-muted-foreground uppercase">Recommendation Rate</span>
          <div className="text-3xl font-black text-emerald-600 dark:text-emerald-400">96%</div>
          <p className="text-xs text-muted-foreground">Players who would play again</p>
        </Card>
      </div>

      <Card className="p-6 rounded-3xl space-y-4">
        <h2 className="text-base font-bold text-foreground">Recent Customer Reviews</h2>
        <div className="space-y-3">
          {[
            {
              name: 'Arjun Verma',
              rating: 5,
              date: 'Yesterday',
              sport: 'Football',
              venue: 'Bhopal Striker Arena',
              comment: 'Exceptional floodlights and high-grip turf surface. Changing rooms were super clean.',
            },
            {
              name: 'Deepak Patel',
              rating: 5,
              date: '3 days ago',
              sport: 'Box Cricket',
              venue: 'Apex Box Cricket Arena',
              comment: 'Great netted pitch with clear boundary lines. Easy entry with digital QR booking.',
            },
            {
              name: 'Vikram Singh',
              rating: 4,
              date: '5 days ago',
              sport: 'Pickleball',
              venue: 'Lake City Sports Club',
              comment: 'Good court bounce and parking space. Looking forward to booking weekly slots.',
            },
          ].map((rev, idx) => (
            <div key={idx} className="p-4 rounded-2xl bg-muted/30 border border-border space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-foreground">{rev.name}</span>
                  <Badge variant="outline" className="text-[10px] font-bold">
                    {rev.sport}
                  </Badge>
                </div>
                <div className="flex items-center gap-1 text-amber-500">
                  {Array.from({ length: rev.rating }).map((_, i) => (
                    <Star key={i} className="w-3.5 h-3.5 fill-amber-500" />
                  ))}
                </div>
              </div>

              <p className="text-muted-foreground">{rev.comment}</p>
              <div className="text-[11px] text-muted-foreground flex items-center justify-between pt-1">
                <span>Facility: {rev.venue}</span>
                <span>{rev.date}</span>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
