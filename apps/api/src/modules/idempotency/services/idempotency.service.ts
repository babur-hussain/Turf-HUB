import { Injectable, ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as crypto from 'crypto';
import { IdempotencyKey, IdempotencyKeyDocument } from '../schemas/idempotency-key.schema';

export interface LockResult {
  isReplay: boolean;
  statusCode?: number;
  responseBody?: any;
  saveResponse?: (statusCode: number, responseBody: any) => Promise<void>;
}

@Injectable()
export class IdempotencyService {
  constructor(
    @InjectModel(IdempotencyKey.name)
    private readonly idempotencyKeyModel: Model<IdempotencyKeyDocument>,
  ) {}

  private canonicalStringify(value: unknown): string {
    if (value === null || typeof value !== 'object') {
      return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
      return `[${value.map(item => this.canonicalStringify(item)).join(',')}]`;
    }
    const entries = Object.keys(value as Record<string, unknown>)
      .sort()
      .map(key => `${JSON.stringify(key)}:${this.canonicalStringify((value as Record<string, unknown>)[key])}`);
    return `{${entries.join(',')}}`;
  }

  /**
   * Generates a deterministic SHA-256 hash of the request body.
   */
  hashPayload(body: any): string {
    if (!body || typeof body !== 'object') {
      return crypto
        .createHash('sha256')
        .update(String(body || ''))
        .digest('hex');
    }
    const sortedString = this.canonicalStringify(body);
    return crypto.createHash('sha256').update(sortedString).digest('hex');
  }

  /**
   * Locks or checks an idempotency key.
   */
  async lockOrCheck(
    userId: string | Types.ObjectId | undefined,
    key: string,
    requestPath: string,
    requestBody: any,
  ): Promise<LockResult> {
    const userOid = userId ? new Types.ObjectId(userId) : undefined;
    const requestHash = this.hashPayload(requestBody);
    const now = new Date();

    // 1. Try to find existing key
    const existing = await this.idempotencyKeyModel.findOne({
      userId: userOid,
      key,
    });

    if (existing) {
      // If completed with a status code
      if (existing.statusCode !== undefined) {
        if (existing.requestHash !== requestHash) {
          throw new UnprocessableEntityException({
            statusCode: 422,
            code: 'IDEMPOTENCY_KEY_REUSED',
            message: 'Idempotency key has already been used with a different request payload.',
          });
        }

        return {
          isReplay: true,
          statusCode: existing.statusCode,
          responseBody: existing.responseBody,
        };
      }

      // If still locked (under 30s)
      const lockAgeMs = now.getTime() - existing.lockedAt.getTime();
      if (lockAgeMs < 30000) {
        throw new ConflictException({
          statusCode: 409,
          code: 'IDEMPOTENCY_KEY_LOCKED',
          message: 'A request with this idempotency key is currently in progress.',
          retryAfterSeconds: 1,
        });
      }

      // If lock is stale (>30s), renew lock
      existing.lockedAt = now;
      existing.requestHash = requestHash;
      existing.requestPath = requestPath;
      await existing.save();

      return {
        isReplay: false,
        saveResponse: async (statusCode: number, responseBody: any) => {
          await this.idempotencyKeyModel.updateOne(
            { _id: existing._id },
            {
              $set: {
                statusCode,
                responseBody,
              },
            },
          );
        },
      };
    }

    // 2. Insert new locked entry
    try {
      const created = await this.idempotencyKeyModel.create({
        userId: userOid,
        key,
        requestPath,
        requestHash,
        lockedAt: now,
      });

      return {
        isReplay: false,
        saveResponse: async (statusCode: number, responseBody: any) => {
          await this.idempotencyKeyModel.updateOne(
            { _id: created._id },
            {
              $set: {
                statusCode,
                responseBody,
              },
            },
          );
        },
      };
    } catch (err: any) {
      if (err.code === 11000) {
        // Race condition duplicate insert
        throw new ConflictException({
          statusCode: 409,
          code: 'IDEMPOTENCY_KEY_LOCKED',
          message: 'A request with this idempotency key is currently in progress.',
          retryAfterSeconds: 1,
        });
      }
      throw err;
    }
  }
}
