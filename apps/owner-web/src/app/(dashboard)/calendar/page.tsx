'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  ChevronLeft,
  ChevronRight,
  Plus,
  Lock,
  Unlock,
  Building2,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { getBrowserApiClient } from '@/lib/api/browser';
import { formatPaise } from '@/lib/utils';
import { toast } from 'sonner';

export default function OwnerCalendarPage() {
  const client = getBrowserApiClient();
  const [selectedDate, setSelectedDate] = useState(
    () => new Date().toISOString().split('T')[0] || '',
  );
  const [selectedVenueId, setSelectedVenueId] = useState<string>('');

  // Fetch owner venues
  const { data: venues = [], isLoading: isVenuesLoading } = useQuery({
    queryKey: ['owner-venues-for-calendar'],
    queryFn: async () => {
      const res = await client.owner.getVenues();
      const list = Array.isArray(res) ? res : res?.data || res?.venues || [];
      if (list.length > 0 && !selectedVenueId) {
        setSelectedVenueId(list[0]._id || list[0].id);
      }
      return list;
    },
  });

  // Fetch calendar slots
  const {
    data: calendarSlots = [],
    isLoading: isSlotsLoading,
    refetch,
  } = useQuery({
    queryKey: ['owner-calendar-slots', selectedVenueId, selectedDate],
    queryFn: async () => {
      if (!selectedVenueId) return [];
      try {
        const res = await client.owner.getCalendar({
          venueId: selectedVenueId,
          date: selectedDate,
        });
        return Array.isArray(res) ? res : res?.slots || res?.data || [];
      } catch {
        return [];
      }
    },
    enabled: Boolean(selectedVenueId && selectedDate),
  });

  const handlePrevDay = () => {
    const cur = new Date(selectedDate);
    cur.setDate(cur.getDate() - 1);
    setSelectedDate(cur.toISOString().split('T')[0] || '');
  };

  const handleNextDay = () => {
    const cur = new Date(selectedDate);
    cur.setDate(cur.getDate() + 1);
    setSelectedDate(cur.toISOString().split('T')[0] || '');
  };

  const activeVenue = venues.find((v: any) => (v._id || v.id) === selectedVenueId) || venues[0];

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-2.5">
            <CalendarIcon className="w-7 h-7 text-primary" />
            <span>Slot Schedule & Court Grid</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Supervise court availability, block maintenance slots, and monitor confirmed bookings in
            real time.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/bookings">
            <Button
              size="sm"
              className="gap-1.5 text-xs font-bold bg-primary text-primary-foreground"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Walk-in Booking</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Facility & Date Selector Bar */}
      <Card className="p-4 rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        {/* Venue Selector */}
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-primary shrink-0" />
          <select
            value={selectedVenueId}
            onChange={e => setSelectedVenueId(e.target.value)}
            className="h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground focus:ring-2 focus:ring-primary focus:outline-none min-w-[200px]"
          >
            {venues.map((v: any) => (
              <option key={v._id || v.id} value={v._id || v.id}>
                {v.name} ({v.address?.city || 'Local'})
              </option>
            ))}
          </select>
        </div>

        {/* Date Stepper */}
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" onClick={handlePrevDay} className="h-9 w-9 p-0">
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Input
            type="date"
            value={selectedDate}
            onChange={e => setSelectedDate(e.target.value)}
            className="h-9 w-36 text-center text-xs font-bold"
          />
          <Button variant="outline" size="sm" onClick={handleNextDay} className="h-9 w-9 p-0">
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </Card>

      {/* Calendar Slots Grid */}
      {isSlotsLoading || isVenuesLoading ? (
        <div className="py-20 flex justify-center">
          <Spinner size="lg" label="Loading court availability..." />
        </div>
      ) : venues.length === 0 ? (
        <Card className="p-12 text-center rounded-3xl border-dashed border-2 flex flex-col items-center justify-center space-y-3">
          <Building2 className="w-8 h-8 text-muted-foreground" />
          <p className="text-sm font-bold text-foreground">No Venues Registered</p>
          <p className="text-xs text-muted-foreground">
            Register your sports turf first to view the slot schedule.
          </p>
          <Link href="/venues/new">
            <Button
              size="sm"
              className="gap-1.5 font-bold bg-primary text-primary-foreground text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Register New Turf</span>
            </Button>
          </Link>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">
              Showing schedule for {activeVenue?.name || 'Selected Arena'} on {selectedDate}
            </span>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Available
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-primary" /> Booked
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground" /> Maintenance
              </span>
            </div>
          </div>

          {/* Slots Table/Grid */}
          {calendarSlots.length === 0 ? (
            <Card className="p-8 text-center rounded-2xl border-dashed border">
              <p className="text-sm font-bold text-foreground">No slots scheduled for this date</p>
              <p className="text-xs text-muted-foreground mt-1">
                Configure ground operating hours and pricing rules to publish bookable slots.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
              {calendarSlots.map((slot: any, idx: number) => {
                const startLabel = slot.startTime
                  ? new Date(slot.startTime).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })
                  : slot.timeWindow || `Slot ${idx + 1}`;
                const endLabel = slot.endTime
                  ? new Date(slot.endTime).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })
                  : '';
                const timeWindow = endLabel ? `${startLabel} - ${endLabel}` : startLabel;
                const isBooked = slot.status === 'BOOKED' || slot.status === 'HELD';
                const isBlocked = slot.status === 'BLOCKED';
                const pricePaise = typeof slot.pricePaise === 'number' ? slot.pricePaise : 0;
                return (
                  <Card
                    key={slot._id || slot.id || timeWindow}
                    className={`p-3.5 rounded-xl border flex flex-col justify-between transition-all ${
                      isBooked
                        ? 'border-primary/40 bg-primary/5 text-foreground'
                        : isBlocked
                          ? 'border-border bg-muted/50 text-muted-foreground'
                          : 'border-border bg-card hover:border-emerald-500/50'
                    }`}
                  >
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold block text-foreground">
                        {timeWindow}
                      </span>
                      <span className="text-[10px] text-muted-foreground block">
                        {isBooked
                          ? 'Confirmed Booking'
                          : isBlocked
                            ? 'Blocked'
                            : 'Open for Booking'}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center justify-between pt-2 border-t border-border/60 text-xs gap-1.5">
                      <span className="font-bold text-foreground">
                        {pricePaise > 0 ? formatPaise(pricePaise) : '—'}
                      </span>
                      {isBooked ? (
                        <Link
                          href={`/matches/new${selectedVenueId ? `?venueId=${encodeURIComponent(selectedVenueId)}` : ''}`}
                          className="inline-flex items-center px-2 py-0.5 rounded bg-primary text-primary-foreground text-[10px] font-extrabold hover:bg-primary/90"
                        >
                          Score match
                        </Link>
                      ) : isBlocked ? (
                        <Badge variant="default" className="text-[9px] uppercase font-bold py-0">
                          BLOCKED
                        </Badge>
                      ) : (
                        <Badge variant="success" className="text-[9px] uppercase font-bold py-0">
                          OPEN
                        </Badge>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
