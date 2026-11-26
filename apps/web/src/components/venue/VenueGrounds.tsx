import React from 'react';
import { Layers, Maximize, ShieldCheck } from 'lucide-react';
import { SportIcon } from '@/components/common/SportIcon';

export interface GroundDetail {
  id: string;
  name: string;
  sport: string;
  surfaceType?: string;
  dimensions?: string;
  maxPlayers?: number;
  description?: string;
}

export function VenueGrounds({ grounds }: { grounds: GroundDetail[] }) {
  if (!grounds || grounds.length === 0) return null;

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-bold text-foreground">Grounds & Pitches</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {grounds.map(g => (
          <div
            key={g.id}
            className="p-5 rounded-2xl bg-card border border-border shadow-xs space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-bold text-base text-foreground">{g.name}</h4>
                <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                  <SportIcon sport={g.sport} className="w-3.5 h-3.5 text-primary" />
                  <span>{g.sport}</span>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-md bg-primary/10 text-primary text-xs font-semibold">
                Available
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 text-xs text-muted-foreground border-t border-border/50">
              {g.surfaceType && (
                <div className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-primary/70 shrink-0" />
                  <span>Surface: <strong className="text-foreground">{g.surfaceType}</strong></span>
                </div>
              )}
              {g.dimensions && (
                <div className="flex items-center gap-1.5">
                  <Maximize className="w-3.5 h-3.5 text-primary/70 shrink-0" />
                  <span>Size: <strong className="text-foreground">{g.dimensions}</strong></span>
                </div>
              )}
              {g.maxPlayers && (
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-primary/70 shrink-0" />
                  <span>Max Capacity: <strong className="text-foreground">{g.maxPlayers} players</strong></span>
                </div>
              )}
            </div>

            {g.description && (
              <p className="text-xs text-muted-foreground pt-1">{g.description}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
