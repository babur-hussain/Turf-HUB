import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import { VenueRepository } from '../repositories/venue.repository';
import { StorageService } from '../../storage/storage.service';

export interface PhotoUploadUrlDto {
  contentType: string; // 'image/jpeg' | 'image/png' | 'image/webp'
  sizeBytes: number;
}

export interface ConfirmPhotoDto {
  key: string;
}

export interface OrderPhotosDto {
  photoUrls: string[];
}

@Injectable()
export class VenuePhotoService {
  private readonly logger = new Logger(VenuePhotoService.name);
  private readonly allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
  private readonly maxSizeBytes = 8 * 1024 * 1024; // 8MB
  private readonly maxPhotosPerVenue = 15;

  constructor(
    private readonly venueRepo: VenueRepository,
    private readonly storageService: StorageService,
    private readonly configService: ConfigService,
  ) {}

  async createPhotoUploadUrl(venueId: string, dto: PhotoUploadUrlDto) {
    const venue = await this.venueRepo.findById(venueId);
    if (!venue) {
      throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue not found' });
    }

    if ((venue.photos || []).length >= this.maxPhotosPerVenue) {
      throw new BadRequestException({
        code: 'PHOTO_LIMIT_EXCEEDED',
        message: `Maximum ${this.maxPhotosPerVenue} photos allowed per venue`,
      });
    }

    if (!this.allowedMimes.includes(dto.contentType)) {
      throw new BadRequestException({
        code: 'INVALID_MIME_TYPE',
        message: `Only JPEG, PNG, and WebP images are supported. Received: ${dto.contentType}`,
      });
    }

    if (dto.sizeBytes > this.maxSizeBytes) {
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: `File size exceeds maximum limit of 8MB. Received: ${dto.sizeBytes} bytes`,
      });
    }

    const tenantId = venue.tenantId.toString();
    const ext =
      dto.contentType === 'image/png' ? 'png' : dto.contentType === 'image/webp' ? 'webp' : 'jpg';
    const key = `tenants/${tenantId}/venues/${venueId}/raw/${new Types.ObjectId().toString()}.${ext}`;
    const bucket = this.configService.get('S3_BUCKET_PUBLIC') || 'turfhub';

    const uploadUrl = await this.storageService.createPresignedPutUrl(
      bucket,
      key,
      dto.contentType,
      300,
    );

    return {
      uploadUrl,
      key,
      bucket,
      expiresInSeconds: 300,
    };
  }

  async confirmPhotoUpload(venueId: string, dto: ConfirmPhotoDto) {
    const venue = await this.venueRepo.findById(venueId);
    if (!venue) {
      throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue not found' });
    }

    const tenantId = venue.tenantId.toString();
    const expectedPrefix = `tenants/${tenantId}/venues/${venueId}/raw/`;
    if (!dto.key.startsWith(expectedPrefix)) {
      throw new BadRequestException({
        code: 'INVALID_S3_KEY',
        message: `Photo key must start with: ${expectedPrefix}`,
      });
    }

    const bucket = this.configService.get('S3_BUCKET_PUBLIC') || 'turfhub';
    const metadata = await this.storageService.headObject(bucket, dto.key);
    if (!metadata.exists) {
      throw new BadRequestException({
        code: 'FILE_NOT_FOUND_IN_STORAGE',
        message: 'Object not found in storage bucket. Complete upload before confirmation.',
      });
    }

    if (metadata.sizeBytes !== undefined && metadata.sizeBytes > this.maxSizeBytes) {
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: `Uploaded photo exceeds the ${Math.round(this.maxSizeBytes / (1024 * 1024))}MB limit.`,
      });
    }

    if (metadata.contentType && !this.allowedMimes.includes(metadata.contentType)) {
      throw new BadRequestException({
        code: 'INVALID_FILE_TYPE',
        message: 'Uploaded object MIME type is not a supported image format.',
      });
    }

    // Public URL for the image
    const photoUrl = this.storageService.getPublicUrl(bucket, dto.key);

    const currentPhotos = venue.photos || [];
    currentPhotos.push(photoUrl);

    await this.venueRepo.findByIdAndUpdate(venueId, {
      $set: { photos: currentPhotos },
    });

    return {
      success: true,
      photos: currentPhotos,
    };
  }

  async orderPhotos(venueId: string, dto: OrderPhotosDto) {
    const venue = await this.venueRepo.findById(venueId);
    if (!venue) {
      throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue not found' });
    }

    const currentSet = new Set(venue.photos || []);
    const isValidReorder =
      dto.photoUrls.length === (venue.photos || []).length &&
      dto.photoUrls.every(url => currentSet.has(url));

    if (!isValidReorder) {
      throw new BadRequestException({
        code: 'INVALID_PHOTO_LIST',
        message: 'Provided photos list does not match existing photos for this venue',
      });
    }

    await this.venueRepo.findByIdAndUpdate(venueId, {
      $set: { photos: dto.photoUrls },
    });

    return { success: true, photos: dto.photoUrls };
  }

  async deletePhoto(venueId: string, photoUrl: string) {
    const venue = await this.venueRepo.findById(venueId);
    if (!venue) {
      throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue not found' });
    }

    const currentPhotos = venue.photos || [];
    const index = currentPhotos.indexOf(photoUrl);
    if (index === -1) {
      throw new NotFoundException({ code: 'PHOTO_NOT_FOUND', message: 'Photo not found in venue' });
    }

    currentPhotos.splice(index, 1);
    await this.venueRepo.findByIdAndUpdate(venueId, {
      $set: { photos: currentPhotos },
    });

    // Extract S3 key from URL and remove
    try {
      const bucket = this.configService.get('S3_BUCKET_PUBLIC') || 'turfhub';
      const parts = photoUrl.split(`${bucket}/`);
      if (parts[1]) {
        await this.storageService.deleteObject(bucket, parts[1]);
      }
    } catch (err: any) {
      this.logger.warn(`Failed to delete photo from storage: ${err.message}`);
    }

    return { success: true, photos: currentPhotos };
  }
}
