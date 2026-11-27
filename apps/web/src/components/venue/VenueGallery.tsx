'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import { X, ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';

export interface VenueGalleryProps {
  images: string[];
  venueName: string;
}

export function VenueGallery({ images, venueName }: VenueGalleryProps) {
  const fallbackImage =
    'https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=1200&auto=format&fit=crop&q=80';
  const displayImages = images.length > 0 ? images : [fallbackImage];

  const [activeIdx, setActiveIdx] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

  const getImageSrc = (index: number) => {
    if (failedImages[index]) return fallbackImage;
    return displayImages[index] || fallbackImage;
  };

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (!isLightboxOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsLightboxOpen(false);
      if (e.key === 'ArrowRight') {
        setActiveIdx(prev => (prev + 1) % displayImages.length);
      }
      if (e.key === 'ArrowLeft') {
        setActiveIdx(prev => (prev - 1 + displayImages.length) % displayImages.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLightboxOpen, displayImages.length]);

  return (
    <div className="space-y-3">
      {/* Main Cover Image */}
      <div
        onClick={() => setIsLightboxOpen(true)}
        className="relative aspect-[16/9] md:aspect-[21/9] w-full bg-muted rounded-2xl overflow-hidden cursor-pointer group shadow-sm"
      >
        <Image
          src={getImageSrc(activeIdx)}
          alt={`${venueName} - Photo ${activeIdx + 1}`}
          fill
          priority
          sizes="(max-width: 1200px) 100vw, 1200px"
          className="object-cover group-hover:scale-102 transition-transform duration-500"
          onError={() => setFailedImages(prev => ({ ...prev, [activeIdx]: true }))}
        />
        <div className="absolute inset-0 bg-black/10 group-hover:bg-black/20 transition-colors" />

        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            setIsLightboxOpen(true);
          }}
          className="absolute bottom-4 right-4 bg-black/60 hover:bg-black/80 text-white backdrop-blur-md px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>View All ({displayImages.length})</span>
        </button>
      </div>

      {/* Thumbnails Row */}
      {displayImages.length > 1 && (
        <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-none">
          {displayImages.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setActiveIdx(i)}
              className={`relative aspect-[16/10] w-20 sm:w-24 shrink-0 rounded-xl overflow-hidden border-2 transition-all ${
                i === activeIdx
                  ? 'border-primary ring-2 ring-primary/30'
                  : 'border-transparent opacity-70 hover:opacity-100'
              }`}
            >
              <Image
                src={getImageSrc(i)}
                alt={`Thumbnail ${i + 1}`}
                fill
                className="object-cover"
                onError={() => setFailedImages(prev => ({ ...prev, [i]: true }))}
              />
            </button>
          ))}
        </div>
      )}

      {/* Lightbox Modal */}
      {isLightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setIsLightboxOpen(false)}
        >
          {/* Close button */}
          <button
            type="button"
            onClick={() => setIsLightboxOpen(false)}
            aria-label="Close photo gallery"
            className="absolute top-4 right-4 text-white/80 hover:text-white p-2 rounded-full bg-white/10 hover:bg-white/20 transition-all z-10"
          >
            <X className="w-6 h-6" />
          </button>

          {/* Lightbox Image Container */}
          <div
            onClick={e => e.stopPropagation()}
            className="relative max-w-5xl w-full h-[80vh] flex items-center justify-center"
          >
            <Image
              src={getImageSrc(activeIdx)}
              alt={`${venueName} preview`}
              fill
              className="object-contain"
              onError={() => setFailedImages(prev => ({ ...prev, [activeIdx]: true }))}
            />
          </div>

          {/* Nav Controls */}
          {displayImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  setActiveIdx(prev => (prev - 1 + displayImages.length) % displayImages.length);
                }}
                aria-label="Previous photo"
                className="absolute left-4 top-1/2 -translate-y-1/2 text-white/80 hover:text-white p-3 rounded-full bg-white/10 hover:bg-white/20 transition-all"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  setActiveIdx(prev => (prev + 1) % displayImages.length);
                }}
                aria-label="Next photo"
                className="absolute right-4 top-1/2 -translate-y-1/2 text-white/80 hover:text-white p-3 rounded-full bg-white/10 hover:bg-white/20 transition-all"
              >
                <ChevronRight className="w-6 h-6" />
              </button>

              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-white/70 text-xs font-semibold px-3 py-1 rounded-full bg-black/50">
                {activeIdx + 1} / {displayImages.length}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
