'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { Star, Upload, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { getBrowserApiClient } from '@/lib/api/browser';
import { toast } from 'sonner';

export interface ReviewModalProps {
  bookingId: string;
  venueName: string;
  open: boolean;
  existingReview?: {
    id: string;
    rating: number;
    comment?: string;
    photos?: string[];
  };
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function ReviewModal({
  bookingId,
  venueName,
  open,
  existingReview,
  onOpenChange,
  onSuccess,
}: ReviewModalProps) {
  const client = getBrowserApiClient();
  const [rating, setRating] = useState<number>(existingReview?.rating || 5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState(existingReview?.comment || '');
  const [photos, setPhotos] = useState<string[]>(existingReview?.photos || []);
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Client-side image upload via presigned S3 url
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (photos.length + files.length > 5) {
      toast.error('Maximum 5 photos allowed per review.');
      return;
    }

    setIsUploading(true);
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) {
          toast.error('Only image files are allowed.');
          continue;
        }

        const presigned = await client.storage.presignedUpload({
          filename: file.name,
          contentType: file.type,
        });

        // Direct S3 PUT
        const uploadRes = await fetch(presigned.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type },
          body: file,
        });

        if (uploadRes.ok) {
          setPhotos(prev => [...prev, presigned.publicUrl]);
        }
      }
      toast.success('Photo uploaded successfully!');
    } catch (err: unknown) {
      toast.error('Failed to upload photo: ' + ((err as Error)?.message || 'Error'));
    } finally {
      setIsUploading(false);
    }
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    try {
      if (existingReview) {
        await client.bookings.updateReview(bookingId, {
          rating,
          comment: comment.trim(),
          photos,
        });
        toast.success('Review updated!');
      } else {
        await client.bookings.createReview(bookingId, {
          rating,
          comment: comment.trim(),
          photos,
        });
        toast.success('Thank you for reviewing the venue!');
      }
      onOpenChange(false);
      onSuccess();
    } catch (err: unknown) {
      toast.error((err as Error)?.message || 'Failed to submit review.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">
            {existingReview ? 'Edit Your Review' : `Review ${venueName}`}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Share your experience to help local sports players find the best grounds.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Star Rating Selector */}
          <div className="space-y-1.5 text-center py-2">
            <span className="text-xs font-semibold text-muted-foreground block">
              How would you rate the turf and facilities?
            </span>
            <div className="flex items-center justify-center gap-1.5">
              {[1, 2, 3, 4, 5].map(star => {
                const filled = (hoverRating || rating) >= star;
                return (
                  <button
                    key={star}
                    type="button"
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => setRating(star)}
                    className="p-1 hover:scale-115 transition-transform cursor-pointer"
                  >
                    <Star
                      className={`w-7 h-7 ${
                        filled ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/30'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
            <span className="text-xs font-bold text-foreground block">
              {rating === 5
                ? 'Excellent! 5/5'
                : rating === 4
                ? 'Very Good 4/5'
                : rating === 3
                ? 'Average 3/5'
                : rating === 2
                ? 'Poor 2/5'
                : 'Terrible 1/5'}
            </span>
          </div>

          {/* Comment with 1000 char counter */}
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Your Review (optional)</span>
              <span>{comment.length} / 1000</span>
            </div>
            <Textarea
              placeholder="Tell others about pitch condition, floodlights, parking, changing rooms..."
              value={comment}
              maxLength={1000}
              onChange={e => setComment(e.target.value)}
              className="text-xs min-h-[90px] rounded-xl"
            />
          </div>

          {/* Photos upload preview */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-muted-foreground block">
              Add Photos ({photos.length} / 5)
            </span>
            <div className="flex flex-wrap gap-2 items-center">
              {photos.map((photoUrl, idx) => (
                <div
                  key={idx}
                  className="relative w-14 h-14 rounded-lg overflow-hidden border border-border group"
                >
                  <Image
                    src={photoUrl}
                    alt="Upload preview"
                    width={56}
                    height={56}
                    unoptimized
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotos(prev => prev.filter((_, i) => i !== idx))}
                    className="absolute top-0.5 right-0.5 bg-black/60 text-white rounded-full p-0.5 hover:bg-black"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}

              {photos.length < 5 && (
                <label className="w-14 h-14 rounded-lg border-2 border-dashed border-input hover:border-primary/60 flex flex-col items-center justify-center cursor-pointer text-muted-foreground hover:text-foreground transition-colors">
                  <Upload className="w-4 h-4" />
                  <span className="text-[9px] mt-0.5">Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={isUploading}
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            isLoading={isSubmitting}
            onClick={handleSubmit}
            className="text-xs font-semibold"
          >
            Submit Review
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
