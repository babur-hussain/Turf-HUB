import React from 'react';
import {
  Trophy,
  Activity,
  Flame,
  Target,
  CircleDot,
  Dumbbell,
  Waves,
  Shield,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type SportType =
  | 'FOOTBALL'
  | 'CRICKET'
  | 'BADMINTON'
  | 'TENNIS'
  | 'BASKETBALL'
  | 'PICKLEBALL'
  | 'PADEL'
  | 'SWIMMING'
  | 'VOLLEYBALL'
  | 'SQUASH'
  | 'TABLE_TENNIS'
  | 'KABADDI'
  | 'HOCKEY'
  | 'OTHER';

const sportIcons: Record<string, LucideIcon> = {
  FOOTBALL: Activity,
  CRICKET: Trophy,
  BADMINTON: Flame,
  TENNIS: CircleDot,
  BASKETBALL: Target,
  PICKLEBALL: CircleDot,
  PADEL: CircleDot,
  SWIMMING: Waves,
  VOLLEYBALL: Target,
  SQUASH: Flame,
  TABLE_TENNIS: CircleDot,
  KABADDI: Shield,
  HOCKEY: Zap,
  OTHER: Dumbbell,
};

export interface SportIconProps extends React.SVGProps<SVGSVGElement> {
  sport: string;
  className?: string;
}

export function SportIcon({ sport, className, ...props }: SportIconProps) {
  const normalized = sport.toUpperCase();
  const IconComponent = sportIcons[normalized] || Dumbbell;

  return <IconComponent className={cn('h-5 w-5', className)} {...props} />;
}
