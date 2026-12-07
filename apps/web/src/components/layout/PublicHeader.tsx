'use client';

import * as React from 'react';
import Link from 'next/link';
import { Trophy, MapPin, ChevronDown, Loader2 } from 'lucide-react';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { UserNav } from '@/components/layout/UserNav';
import { useCity } from '@/lib/location/city-context';

export function PublicHeader() {
  const { selectedCity, openCityPicker, isDetecting } = useCity();

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/70 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="container mx-auto flex h-16 items-center justify-between px-4 sm:px-6">
        {/* Brand & City Picker */}
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2 font-bold text-xl text-primary tracking-tight"
          >
            <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center text-primary-foreground shadow-sm">
              <Trophy className="h-5 w-5" />
            </div>
            <span>Turf Host</span>
          </Link>

          {/* Live City Selector Button */}
          <button
            type="button"
            onClick={openCityPicker}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-muted font-semibold text-xs text-foreground transition-all border border-transparent hover:border-border cursor-pointer group"
            title="Click to search any city or auto-detect location"
          >
            <MapPin className="h-4 w-4 text-primary group-hover:scale-110 transition-transform" />
            <span className="font-bold tracking-tight">{selectedCity}</span>
            {isDetecting ? (
              <Loader2 className="h-3 w-3 animate-spin text-primary" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" />
            )}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-muted-foreground">
          <Link href="/venues" className="hover:text-foreground transition-colors">
            Find Grounds
          </Link>
          <Link href="/for-owners" className="hover:text-foreground transition-colors">
            List Your Turf
          </Link>
          <Link href="/about" className="hover:text-foreground transition-colors">
            About
          </Link>
          <Link href="/help" className="hover:text-foreground transition-colors">
            Help
          </Link>
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageSwitcher />
          <ThemeToggle />
          <NotificationBell />
          <UserNav />
        </div>
      </div>
    </header>
  );
}
