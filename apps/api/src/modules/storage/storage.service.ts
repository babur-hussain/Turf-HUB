import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface HeadObjectResult {
  exists: boolean;
  sizeBytes?: number;
  contentType?: string;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private s3Client: S3Client | null = null;
  private readonly isMock: boolean;
  // In-memory registry for mock/test environments
  private readonly mockObjects = new Map<string, { sizeBytes: number; contentType: string }>();
  private readonly mockBuffers = new Map<string, Buffer>();

  constructor(private readonly config: ConfigService) {
    const region = this.config.get<string>('AWS_REGION') || 'ap-southeast-2';
    const endpoint = this.config.get<string>('S3_ENDPOINT');
    const nodeEnv = this.config.get<string>('NODE_ENV') || process.env.NODE_ENV;
    const isProd = nodeEnv === 'production';

    const accessKeyId =
      this.config.get<string>('AWS_ACCESS_KEY_ID') || (isProd ? '' : 'minioadmin');
    const secretAccessKey =
      this.config.get<string>('AWS_SECRET_ACCESS_KEY') || (isProd ? '' : 'minioadmin');

    // In test environment without an explicit S3_ENDPOINT, allow mock fallback
    this.isMock = nodeEnv === 'test' && !endpoint;

    if (!this.isMock) {
      if (isProd && (!accessKeyId || !secretAccessKey)) {
        this.logger.warn('AWS S3 credentials missing in production StorageService configuration.');
      }
      this.s3Client = new S3Client({
        region,
        endpoint: endpoint || undefined,
        forcePathStyle: Boolean(endpoint), // Required for MinIO
        ...(accessKeyId && secretAccessKey
          ? {
              credentials: {
                accessKeyId,
                secretAccessKey,
              },
            }
          : {}),
      });
      this.logger.log(
        `StorageService initialized with S3 (region: ${region}, endpoint: ${endpoint || 'AWS S3 standard'})`,
      );
    } else {
      this.logger.log('StorageService initialized in test mock mode');
    }
  }

  /**
   * Generates a presigned PUT URL for client-side direct uploads.
   */
  async getPresignedUploadUrl(
    bucket: string,
    key: string,
    contentType: string,
    expiresIn = 300,
  ): Promise<string> {
    if (this.isMock || !this.s3Client) {
      // Mock upload URL for tests
      this.mockObjects.set(`${bucket}:${key}`, { sizeBytes: 1024, contentType });
      return `https://mock-s3.local/${bucket}/${key}?presigned=put&expires=${expiresIn}`;
    }

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      ServerSideEncryption: 'AES256',
    });

    return getSignedUrl(this.s3Client, command, { expiresIn });
  }

  async createPresignedPutUrl(
    bucket: string,
    key: string,
    contentType: string,
    expiresIn = 300,
  ): Promise<string> {
    return this.getPresignedUploadUrl(bucket, key, contentType, expiresIn);
  }

  /**
   * Generates public URL for an S3 object.
   */
  getPublicUrl(bucket: string, key: string): string {
    const endpoint = this.config.get<string>('S3_ENDPOINT');
    if (endpoint) {
      return `${endpoint}/${bucket}/${key}`;
    }
    const region = this.config.get<string>('AWS_REGION') || 'ap-southeast-2';
    return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
  }

  /**
   * Generates a short-lived presigned GET URL for viewing private documents.
   */
  async getPresignedDownloadUrl(bucket: string, key: string, expiresIn = 300): Promise<string> {
    if (this.isMock || !this.s3Client) {
      return `https://mock-s3.local/${bucket}/${key}?presigned=get&expires=${expiresIn}`;
    }

    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    });

    return getSignedUrl(this.s3Client, command, { expiresIn });
  }

  /**
   * HEAD object to verify presence, size, and content type.
   */
  async headObject(bucket: string, key: string): Promise<HeadObjectResult> {
    if (this.isMock || !this.s3Client) {
      const mock = this.mockObjects.get(`${bucket}:${key}`);
      if (mock) {
        return { exists: true, sizeBytes: mock.sizeBytes, contentType: mock.contentType };
      }
      return { exists: false };
    }

    try {
      const command = new HeadObjectCommand({ Bucket: bucket, Key: key });
      const res = await this.s3Client.send(command);
      return {
        exists: true,
        sizeBytes: res.ContentLength,
        contentType: res.ContentType,
      };
    } catch (err: any) {
      if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) {
        return { exists: false };
      }
      this.logger.warn(`Failed HEAD object for ${bucket}/${key}: ${err.message}`);
      return { exists: false };
    }
  }

  /**
   * Uploads raw bytes privately (used for compressed archival logs).
   */
  async putObject(
    bucket: string,
    key: string,
    body: Buffer,
    contentType = 'application/octet-stream',
  ): Promise<void> {
    if (this.isMock || !this.s3Client) {
      this.mockObjects.set(`${bucket}:${key}`, { sizeBytes: body.byteLength, contentType });
      this.mockBuffers.set(`${bucket}:${key}`, Buffer.from(body));
      return;
    }

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      ServerSideEncryption: 'AES256',
    });
    await this.s3Client.send(command);
  }

  /**
   * Downloads raw object bytes (used for transparent archival rehydration).
   */
  async getObjectBuffer(bucket: string, key: string): Promise<Buffer> {
    if (this.isMock || !this.s3Client) {
      const buf = this.mockBuffers.get(`${bucket}:${key}`);
      if (!buf) {
        throw new Error(`Mock object not found: ${bucket}/${key}`);
      }
      return Buffer.from(buf);
    }

    const command = new GetObjectCommand({ Bucket: bucket, Key: key });
    const res = await this.s3Client.send(command);
    if (!res.Body) {
      throw new Error(`Empty S3 body for ${bucket}/${key}`);
    }
    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  /**
   * Deletes an object.
   */
  async deleteObject(bucket: string, key: string): Promise<void> {
    if (this.isMock || !this.s3Client) {
      this.mockObjects.delete(`${bucket}:${key}`);
      this.mockBuffers.delete(`${bucket}:${key}`);
      return;
    }

    const command = new DeleteObjectCommand({ Bucket: bucket, Key: key });
    await this.s3Client.send(command);
  }

  /**
   * Helper to manually populate mock object metadata in tests
   */
  setMockObject(bucket: string, key: string, sizeBytes: number, contentType: string) {
    this.mockObjects.set(`${bucket}:${key}`, { sizeBytes, contentType });
  }
}
