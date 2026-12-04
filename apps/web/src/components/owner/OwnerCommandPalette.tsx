'use client';

import React, { useEffect, useState } from 'react';
import { Command } from 'cmdk';
import { useRouter } from 'next/navigation';
import { BookOpen, Building2, Calendar, Plus, Search, Trophy } from 'lucide-react';

export function OwnerCommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigateTo = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open owner command palette"
        className="inline-flex items-center gap-2 min-h-[38px] px-3 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-muted-foreground"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Quick jump</span>
        <kbd className="hidden md:inline-block px-1.5 py-0.5 rounded bg-muted text-[10px] font-mono">
          ⌘K
        </kbd>
      </button>

      <Command.Dialog
        open={open}
        onOpenChange={setOpen}
        label="Owner command palette"
        className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/50 backdrop-blur-xs"
      >
        <div className="w-full max-w-lg rounded-2xl border border-border bg-card text-foreground shadow-2xl overflow-hidden">
          <div className="flex items-center border-b border-border px-3">
            <Search className="h-4 w-4 text-muted-foreground mr-2 shrink-0" />
            <Command.Input
              placeholder="Jump to matches, new scorecard, calendar, or bookings…"
              className="w-full h-12 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <Command.List className="max-h-72 overflow-y-auto p-2 text-sm">
            <Command.Empty className="py-6 text-center text-xs text-muted-foreground">
              No matching command found.
            </Command.Empty>
            <Command.Group
              heading="Scoring Console"
              className="text-[11px] font-bold text-muted-foreground px-2 py-1"
            >
              <Command.Item
                value="Matches scoring list live scoreboards"
                onSelect={() => navigateTo('/owner/matches')}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer aria-selected:bg-primary/10 text-foreground font-semibold"
              >
                <Trophy className="h-4 w-4 text-primary" />
                <span>All Matches &amp; Live Scoreboards</span>
              </Command.Item>
              <Command.Item
                value="New match start scorecard create match wizard"
                onSelect={() => navigateTo('/owner/matches/new')}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer aria-selected:bg-primary/10 text-foreground font-semibold"
              >
                <Plus className="h-4 w-4 text-primary" />
                <span>New Live Match (6-step Wizard)</span>
              </Command.Item>
              <Command.Item
                value="TV Displays Clubhouse screens pairing"
                onSelect={() => navigateTo('/owner/displays')}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer aria-selected:bg-primary/10 text-foreground font-semibold"
              >
                <Trophy className="h-4 w-4 text-primary" />
                <span>Clubhouse TV Displays &amp; Pairing</span>
              </Command.Item>
            </Command.Group>
            <Command.Group
              heading="Operations"
              className="text-[11px] font-bold text-muted-foreground px-2 py-1 mt-1"
            >
              <Command.Item
                value="Slot calendar schedule turf"
                onSelect={() => navigateTo('/owner/calendar')}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer aria-selected:bg-primary/10 text-foreground font-semibold"
              >
                <Calendar className="h-4 w-4" />
                <span>Slot Calendar</span>
              </Command.Item>
              <Command.Item
                value="Bookings walk-ins customer slots"
                onSelect={() => navigateTo('/owner/bookings')}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer aria-selected:bg-primary/10 text-foreground font-semibold"
              >
                <BookOpen className="h-4 w-4" />
                <span>Bookings &amp; Walk-ins</span>
              </Command.Item>
              <Command.Item
                value="Venues grounds pitches"
                onSelect={() => navigateTo('/owner/venues')}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer aria-selected:bg-primary/10 text-foreground font-semibold"
              >
                <Building2 className="h-4 w-4" />
                <span>Venues &amp; Turfs</span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </div>
      </Command.Dialog>
    </>
  );
}
