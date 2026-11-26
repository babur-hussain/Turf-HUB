'use client';

import * as React from 'react';
import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface RatingStarsProps {
  rating: number; // 0 to 5
  max?: number;
  readOnly?: boolean;
  onChange?: (rating: number) => void;
  size?: 'sm' | 'md' | 'lg';
  showNumber?: boolean;
  count?: number; // total review count e.g. (142)
  className?: string;
}

const sizeClasses = {
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
  lg: 'h-5 w-5',
};

export function RatingStars({
  rating,
  max = 5,
  readOnly = true,
  onChange,
  size = 'md',
  showNumber = false,
  count,
  className,
}: RatingStarsProps) {
  const [hoverRating, setHoverRating] = React.useState<number | null>(null);

  const displayRating = hoverRating !== null ? hoverRating : rating;

  return (
    <div
      className={cn('inline-flex items-center gap-1', className)}
      role={readOnly ? 'img' : 'radiogroup'}
      aria-label={`Rating: ${rating} out of ${max} stars`}
    >
      <div className="flex items-center gap-0.5">
        {Array.from({ length: max }).map((_, index) => {
          const starValue = index + 1;
          const isFilled = starValue <= Math.floor(displayRating);
          const isHalf =
            !isFilled &&
            starValue === Math.ceil(displayRating) &&
            displayRating % 1 >= 0.25;

          return (
            <button
              key={index}
              type="button"
              disabled={readOnly}
              onClick={() => !readOnly && onChange?.(starValue)}
              onMouseEnter={() => !readOnly && setHoverRating(starValue)}
              onMouseLeave={() => !readOnly && setHoverRating(null)}
              className={cn(
                'focus:outline-none transition-transform',
                !readOnly && 'hover:scale-110 cursor-pointer p-0.5',
                readOnly && 'cursor-default'
              )}
              aria-label={`${starValue} star${starValue > 1 ? 's' : ''}`}
            >
              <Star
                className={cn(
                  sizeClasses[size],
                  isFilled && 'text-amber-500 fill-amber-500',
                  isHalf && 'text-amber-500 fill-amber-500/50',
                  !isFilled && !isHalf && 'text-muted-foreground/30'
                )}
              />
            </button>
          );
        })}
      </div>

      {showNumber && (
        <span className="text-sm font-semibold ml-1 text-foreground">
          {rating.toFixed(1)}
        </span>
      )}

      {typeof count === 'number' && (
        <span className="text-xs text-muted-foreground">({count})</span>
      )}
    </div>
  );
}
