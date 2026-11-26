import React from 'react';
import {
  Zap,
  Car,
  DoorOpen,
  Droplets,
  ShowerHead,
  Eye,
  Coffee,
  HeartPulse,
  Wifi,
  Package,
  type LucideIcon,
} from 'lucide-react';

const AMENITY_MAP: Record<string, { label: string; icon: LucideIcon }> = {
  floodlights: { label: 'LED Floodlights', icon: Zap },
  parking: { label: 'Free Parking', icon: Car },
  changingrooms: { label: 'Changing Rooms', icon: DoorOpen },
  washroom: { label: 'Clean Washrooms', icon: ShowerHead },
  drinkingwater: { label: 'Filtered Water', icon: Droplets },
  cctv: { label: '24/7 CCTV Security', icon: Eye },
  equipmentrental: { label: 'Equipment Rental', icon: Package },
  cafeteria: { label: 'Cafeteria / Snacks', icon: Coffee },
  firstaid: { label: 'First Aid Kit', icon: HeartPulse },
  wifi: { label: 'Free Wi-Fi', icon: Wifi },
};

function normalizeKey(k: string): string {
  return k.replace(/[-_\s]/g, '').toLowerCase();
}

export function VenueAmenities({
  amenities,
}: {
  amenities?: Record<string, boolean> | string[];
}) {
  let activeKeys: string[] = [];
  if (Array.isArray(amenities)) {
    activeKeys = amenities.map(String);
  } else if (amenities && typeof amenities === 'object') {
    activeKeys = Object.entries(amenities)
      .filter(([_, enabled]) => Boolean(enabled))
      .map(([k]) => k);
  }

  const activeAmenities = activeKeys.map(rawKey => {
    const norm = normalizeKey(rawKey);
    const mapped = AMENITY_MAP[norm];
    return {
      key: rawKey,
      label: mapped ? mapped.label : rawKey.replace(/_/g, ' '),
      icon: mapped ? mapped.icon : Zap,
    };
  });

  if (activeAmenities.length === 0) return null;

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold text-foreground">Venue Amenities</h3>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {activeAmenities.map(a => {
          const Icon = a.icon;
          return (
            <div
              key={a.key}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-card border border-border text-xs font-semibold text-foreground"
            >
              <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4" />
              </div>
              <span className="line-clamp-1">{a.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
