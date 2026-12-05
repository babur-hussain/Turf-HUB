import { Controller, Post, Body, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import * as path from 'path';
import { StorageService } from './storage.service';
import { PresignedUploadDto } from './dto/presigned-upload.dto';

@ApiTags('Storage')
@ApiBearerAuth()
@Controller('storage')
export class StorageController {
  constructor(
    private readonly storageService: StorageService,
    private readonly config: ConfigService,
  ) {}

  @Post('presigned-upload')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({
    summary: 'Generate a short-lived presigned upload URL for direct client S3 upload',
  })
  @ApiResponse({ status: 201, description: 'Presigned upload URL generated' })
  async getPresignedUploadUrl(@Req() req: any, @Body() dto: PresignedUploadDto) {
    const userId = req.user.userId;
    // Always enforce configured server bucket — never let clients choose arbitrary S3 buckets
    const bucket = this.config.get<string>('S3_BUCKET_PUBLIC') || 'turfhub';
    const baseName = path.posix.basename(dto.filename.replace(/\\/g, '/'));
    const sanitizedName = baseName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '_');
    const key = `user-uploads/${userId}/${Date.now()}-${sanitizedName}`;

    const uploadUrl = await this.storageService.getPresignedUploadUrl(
      bucket,
      key,
      dto.contentType,
      300,
    );

    const publicUrl = this.storageService.getPublicUrl(bucket, key);

    return {
      uploadUrl,
      key,
      publicUrl,
      expiresInSeconds: 300,
    };
  }
}
