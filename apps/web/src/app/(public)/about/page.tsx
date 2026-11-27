import React from 'react';
import { ShieldCheck, Trophy, Heart } from 'lucide-react';

export const metadata = {
  title: 'About Us | Turf Host',
  description:
    'Learn about Turf Host - our mission to empower recreational sports in India with seamless turf discovery, fair pricing, and real-time slot booking.',
};

export default function AboutPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl space-y-12">
      <div className="text-center space-y-3">
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-foreground">
          Empowering Sports in India
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto">
          Turf Host was built with a simple conviction: finding a clean turf and playing a match
          with your friends should take 30 seconds, not 10 phone calls.
        </p>
      </div>

      <div className="p-8 rounded-3xl bg-card border border-border shadow-xs space-y-4">
        <h2 className="text-xl font-bold text-foreground">Our Story & Mission</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Across cities in India, thousands of recreational athletes play box cricket, 5v5 football,
          and badminton every evening. Yet until recently, booking a slot meant calling turf
          managers, dealing with handwritten paper registers, and risking double-booked slots upon
          arrival.
        </p>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Turf Host connects players directly to verified local venues with guaranteed 10-minute
          slot locks, instant QR check-in passes, and direct bank refunds. We empower turf
          entrepreneurs with modern management software while protecting players with transparent
          pricing.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div className="p-6 rounded-2xl bg-card border border-border space-y-2 text-center">
          <ShieldCheck className="w-8 h-8 text-primary mx-auto" />
          <h3 className="font-bold text-base text-foreground">Zero Hidden Fees</h3>
          <p className="text-xs text-muted-foreground">
            What you see is what you pay. No convenience charges added at checkout.
          </p>
        </div>

        <div className="p-6 rounded-2xl bg-card border border-border space-y-2 text-center">
          <Trophy className="w-8 h-8 text-primary mx-auto" />
          <h3 className="font-bold text-base text-foreground">Verified Standards</h3>
          <p className="text-xs text-muted-foreground">
            Every listed pitch is checked for playing surface quality and floodlighting.
          </p>
        </div>

        <div className="p-6 rounded-2xl bg-card border border-border space-y-2 text-center">
          <Heart className="w-8 h-8 text-primary mx-auto" />
          <h3 className="font-bold text-base text-foreground">Fair to Owners</h3>
          <p className="text-xs text-muted-foreground">
            Flat 2.5% platform fee allows arena operators to thrive and reinvest in their grounds.
          </p>
        </div>
      </div>
    </div>
  );
}
