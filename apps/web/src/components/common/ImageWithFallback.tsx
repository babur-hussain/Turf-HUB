'use client';

import * as React from 'react';
import Image, { type ImageProps } from 'next/image';
import { ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ImageWithFallbackProps extends Omit<ImageProps, 'onError'> {
  fallbackSrc?: string;
  aspectRatio?: 'video' | 'square' | 'wide' | 'auto';
}

const aspectClasses = {
  video: 'aspect-video',
  square: 'aspect-square',
  wide: 'aspect-[21/9]',
  auto: '',
};

export function ImageWithFallback({
  src,
  alt,
  className,
  aspectRatio = 'auto',
  ...props
}: ImageWithFallbackProps) {
  const [hasError, setHasError] = React.useState(false);

  if (hasError || !src) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center bg-muted text-muted-foreground rounded-lg border border-border/50',
          aspectClasses[aspectRatio],
          className
        )}
        role="img"
        aria-label={alt}
      >
        <ImageOff className="h-8 w-8 opacity-40 mb-1" />
        <span className="text-xs opacity-60">Image unavailable</span>
      </div>
    );
  }

  return (
    <div className={cn('relative overflow-hidden', aspectClasses[aspectRatio], className)}>
      <Image
        src={src}
        alt={alt}
        onError={() => setHasError(true)}
        className="object-cover w-full h-full"
        {...props}
      />
    </div>
  );
}
