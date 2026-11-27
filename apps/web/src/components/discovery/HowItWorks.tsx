import React from 'react';
import { Search, CalendarCheck, QrCode } from 'lucide-react';

export function HowItWorks() {
  const steps = [
    {
      step: '01',
      icon: Search,
      title: 'Find Your Arena',
      desc: 'Discover certified turfs, football pitches, and badminton courts with real-time live availability.',
    },
    {
      step: '02',
      icon: CalendarCheck,
      title: 'Book & Pay Instantly',
      desc: 'Lock your slot with guaranteed 10-minute hold. Pay seamlessly via UPI, Cards, or Netbanking.',
    },
    {
      step: '03',
      icon: QrCode,
      title: 'Show QR & Play',
      desc: 'Head to the turf, flash your digital check-in QR pass to the venue staff, and kick off your match.',
    },
  ];

  return (
    <section className="py-16 border-t border-b border-border/50 bg-muted/20 -mx-4 sm:-mx-6 px-4 sm:px-6 my-12">
      <div className="max-w-5xl mx-auto text-center mb-12">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
          How Turf Host Works
        </h2>
        <p className="text-sm sm:text-base text-muted-foreground mt-2 max-w-xl mx-auto">
          Book sports turfs across India in three simple steps. No phone calls, zero hidden charges.
        </p>
      </div>

      <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8">
        {steps.map(s => {
          const Icon = s.icon;
          return (
            <div
              key={s.step}
              className="relative p-6 rounded-2xl bg-card border border-border flex flex-col items-center text-center shadow-sm"
            >
              <div className="absolute -top-3.5 left-6 bg-primary text-primary-foreground text-xs font-black px-2.5 py-0.5 rounded-full">
                {s.step}
              </div>
              <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-4 mt-2">
                <Icon className="w-7 h-7" />
              </div>
              <h3 className="font-bold text-lg text-foreground mb-2">{s.title}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{s.desc}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
