'use client';

import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Calendar,
  Clock,
  MapPin,
  ExternalLink,
  Sun,
  Printer,
  CalendarPlus,
  Copy,
  Check,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { MoneyText } from '@/components/common/MoneyText';
import { SportIcon } from '@/components/common/SportIcon';
import { toast } from 'sonner';

export interface BookingPassProps {
  booking: {
    id: string;
    bookingCode: string;
    status: string;
    venueName: string;
    venueLocality?: string;
    groundName: string;
    sport: string;
    startTime: string | Date;
    endTime: string | Date;
    customer: { name: string; phone: string };
    totalPaise: number;
    qrPayload?: string;
    addOns?: Array<{ name: string; quantity: number; pricePaise: number }>;
    players?: Array<{ name: string; phone?: string; role?: string }>;
    teamName?: string;
    notes?: string;
  };
}

export function BookingPass({ booking }: BookingPassProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isHighBrightness, setIsHighBrightness] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const qrData =
    booking.qrPayload ||
    JSON.stringify({
      code: booking.bookingCode,
      id: booking.id,
      issuedAt: new Date().toISOString(),
    });

  // Render QR Code onto Canvas
  useEffect(() => {
    if (!canvasRef.current || !qrData) return;
    QRCode.toCanvas(canvasRef.current, qrData, {
      width: 220,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    });
  }, [qrData]);

  const handleCopyCode = async () => {
    await navigator.clipboard.writeText(booking.bookingCode);
    setCopiedCode(true);
    toast.success('Booking code copied!');
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  // Generate and download .ics calendar event (UTC times, Asia/Kolkata context)
  const handleAddToCalendar = () => {
    const startDate = new Date(booking.startTime);
    const endDate = new Date(booking.endTime);

    const formatIcsDate = (date: Date) =>
      date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

    const uid = `${booking.id}@turfhub.in`;
    const now = formatIcsDate(new Date());
    const dtStart = formatIcsDate(startDate);
    const dtEnd = formatIcsDate(endDate);

    const icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//TurfHost//Sports Booking//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${now}`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `SUMMARY:${booking.sport} Match at ${booking.venueName}`,
      `DESCRIPTION:Booking #${booking.bookingCode}. Ground: ${booking.groundName}. Please arrive 10 minutes before slot start.`,
      `LOCATION:${booking.venueName}, ${booking.venueLocality || ''}`,
      'STATUS:CONFIRMED',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `turfhub-${booking.bookingCode}.ics`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Calendar event downloaded (.ics)!');
  };

  const startDate = new Date(booking.startTime);
  const endDate = new Date(booking.endTime);
  const dateFormatted = startDate.toLocaleDateString('en-IN', {
    weekday: 'long',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const timeFormatted = `${startDate.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })} - ${endDate.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })}`;

  const directionsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${booking.venueName}, ${booking.venueLocality || ''}`,
  )}`;

  return (
    <div className="max-w-xl mx-auto space-y-6">
      {/* Success Badge Header */}
      <div className="text-center space-y-2 print:hidden">
        <div className="w-16 h-16 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-sm">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-foreground">Booking Confirmed!</h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Your slot is officially locked. Show this digital QR pass at the turf counter to check in.
        </p>
      </div>

      {/* Digital Check-in Pass Card */}
      <div
        className={`rounded-3xl border border-border shadow-xl overflow-hidden transition-all duration-300 ${
          isHighBrightness
            ? 'bg-white text-slate-900 border-white ring-8 ring-white shadow-2xl'
            : 'bg-card text-foreground'
        }`}
      >
        {/* Pass Top Header */}
        <div className="p-6 bg-primary/10 border-b border-border/80 flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
              Turf Host Digital Entry Pass
            </span>
            <h2 className="text-xl font-black">{booking.venueName}</h2>
            <p className="text-xs text-muted-foreground font-medium">
              {booking.groundName} • {booking.sport}
            </p>
          </div>

          <div className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0">
            <SportIcon sport={booking.sport} className="w-5 h-5" />
          </div>
        </div>

        {/* Pass Body: QR Code and Booking Details */}
        <div className="p-6 space-y-6">
          {/* QR Code Section */}
          <div className="flex flex-col items-center justify-center space-y-3">
            <div className="p-3 bg-white rounded-2xl shadow-md border border-slate-200">
              <canvas ref={canvasRef} className="rounded-lg" />
            </div>

            {/* Brightness Mode Toggle */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsHighBrightness(prev => !prev)}
              className="text-xs print:hidden"
            >
              <Sun className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
              <span>{isHighBrightness ? 'Standard Mode' : 'High Scanner Brightness'}</span>
            </Button>
          </div>

          {/* Booking Code with Copy */}
          <div className="flex items-center justify-between p-3.5 rounded-2xl bg-muted/40 border border-border">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Booking Reference Code
              </div>
              <span className="text-xl font-mono font-black text-foreground">
                {booking.bookingCode}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleCopyCode}
              className="print:hidden text-xs"
            >
              {copiedCode ? (
                <Check className="w-4 h-4 text-emerald-500 mr-1" />
              ) : (
                <Copy className="w-4 h-4 mr-1 text-muted-foreground" />
              )}
              <span>{copiedCode ? 'Copied' : 'Copy'}</span>
            </Button>
          </div>

          {/* Timing & Player Details */}
          <div className="grid grid-cols-2 gap-4 text-xs pt-1 border-t border-border/80">
            <div className="space-y-1">
              <span className="text-muted-foreground font-semibold flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-primary" />
                Date
              </span>
              <p className="font-bold text-foreground text-sm">{dateFormatted}</p>
            </div>

            <div className="space-y-1">
              <span className="text-muted-foreground font-semibold flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-primary" />
                Time Slot
              </span>
              <p className="font-bold text-foreground text-sm">{timeFormatted}</p>
            </div>

            <div className="space-y-1">
              <span className="text-muted-foreground font-semibold">Booked Under</span>
              <p className="font-bold text-foreground">{booking.customer.name}</p>
              <p className="text-muted-foreground text-[11px]">{booking.customer.phone}</p>
              {booking.teamName && (
                <p className="text-primary font-bold text-[11px] mt-0.5">
                  Team: {booking.teamName}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <span className="text-muted-foreground font-semibold">Total Paid</span>
              <p className="font-extrabold text-foreground text-base">
                <MoneyText amountPaise={booking.totalPaise} />
              </p>
              <span className="inline-block text-[10px] text-emerald-600 font-semibold">
                ● Payment Verified
              </span>
            </div>
          </div>

          {/* Add-ons & Equipment Rented */}
          {booking.addOns && booking.addOns.length > 0 && (
            <div className="pt-3 border-t border-border/80 space-y-1.5 text-xs">
              <span className="text-muted-foreground font-semibold uppercase tracking-wider text-[10px] block">
                Equipment & Add-ons Rented
              </span>
              <div className="flex flex-wrap gap-2">
                {booking.addOns.map((addon, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary font-semibold text-[11px]"
                  >
                    {addon.name} (x{addon.quantity})
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Squad / Player Roster */}
          {booking.players && booking.players.length > 0 && (
            <div className="pt-3 border-t border-border/80 space-y-1.5 text-xs">
              <span className="text-muted-foreground font-semibold uppercase tracking-wider text-[10px] block">
                Squad Lineup
              </span>
              <div className="flex flex-wrap gap-1.5">
                {booking.players.map((p, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded-md bg-muted text-foreground text-[11px] font-medium border border-border"
                  >
                    {p.name} {p.role ? `(${p.role})` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Directions Strip */}
        <div className="p-4 bg-muted/20 border-t border-border flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5 text-muted-foreground line-clamp-1">
            <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>{booking.venueLocality || booking.venueName}</span>
          </div>
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary font-bold hover:underline flex items-center gap-1 shrink-0 print:hidden"
          >
            <span>Get Directions</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Actions Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 print:hidden">
        <Button
          onClick={handleAddToCalendar}
          variant="outline"
          className="flex-1 py-3 text-xs font-semibold rounded-2xl"
        >
          <CalendarPlus className="w-4 h-4 mr-2 text-primary" />
          Add to Calendar (.ics)
        </Button>

        <Button
          onClick={handlePrint}
          variant="outline"
          className="flex-1 py-3 text-xs font-semibold rounded-2xl"
        >
          <Printer className="w-4 h-4 mr-2" />
          Print Pass / Receipt
        </Button>
      </div>
    </div>
  );
}
