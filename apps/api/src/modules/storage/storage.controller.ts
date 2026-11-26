import { Controller, Post, Body, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { StorageService } from './storage.service';
import { PresignedUploadDto } from './dto/presigned-upload.dto';

@ApiTags('Storage')
@ApiBearerAuth()
@Controller('v1/storage')
export class StorageController {
  constructor(
    private readonly storageService: StorageService,
    private readonly config: ConfigService,
  ) {}

  @Post('presigned-upload')
  @ApiOperation({ summary: 'Generate a short-lived presigned upload URL for direct client S3 upload' })
  @ApiResponse({ status: 201, description: 'Presigned upload URL generated' })
  async getPresignedUploadUrl(@Req() req: any, @Body() dto: PresignedUploadDto) {
    const userId = req.user.userId;
    const bucket = dto.bucket || this.config.get<string>('S3_BUCKET_PUBLIC') || 'turfhub-public';
    const sanitizedName = dto.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `user-uploads/${userId}/${Date.now()}-${sanitizedName}`;

    const uploadUrl = await this.storageService.getPresignedUploadUrl(
      bucket,
      key,
      dto.contentType,
      300,
    );

    const endpoint = this.config.get<string>('S3_PUBLIC_ENDPOINT') || this.config.get<string>('S3_ENDPOINT') || 'https://s3.ap-south-1.amazonaws.com';
    const publicUrl = `${endpoint}/${bucket}/${key}`;

    return {
      uploadUrl,
      key,
      publicUrl,
      expiresInSeconds: 300,
    };
  }
}
