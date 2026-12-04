import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, QueryOptions, Types } from 'mongoose';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';
import { TvDisplay, TvDisplayDocument } from '../schemas/tv-display.schema';
import { PairingSession, PairingSessionDocument } from '../schemas/pairing-session.schema';

@Injectable()
export class TvDisplayRepository extends TenantScopedRepository<TvDisplayDocument> {
  constructor(
    @InjectModel(TvDisplay.name) model: Model<TvDisplayDocument>,
    @InjectModel(PairingSession.name)
    private readonly pairingModel: Model<PairingSessionDocument>,
  ) {
    super(model);
  }

  private get bypassOptions(): QueryOptions<TvDisplayDocument> {
    return { bypassTenantGuard: true } as unknown as QueryOptions<TvDisplayDocument>;
  }

  async createPairingSession(data: {
    code: string;
    deviceSecretHash: string;
    expiresAt: Date;
  }): Promise<PairingSessionDocument> {
    return this.pairingModel.create({
      code: data.code,
      deviceSecretHash: data.deviceSecretHash,
      status: 'PENDING',
      expiresAt: data.expiresAt,
    });
  }

  async findPairingByCode(code: string): Promise<PairingSessionDocument | null> {
    return this.pairingModel.findOne({ code: code.trim().toUpperCase() }).exec();
  }

  async markPairingClaimed(
    sessionId: string | Types.ObjectId,
    displayId: Types.ObjectId,
  ): Promise<PairingSessionDocument | null> {
    return this.pairingModel
      .findOneAndUpdate(
        { _id: sessionId, status: 'PENDING' },
        { $set: { status: 'CLAIMED', displayId } },
        { new: true },
      )
      .exec();
  }

  async listActiveDisplaysForTenant(venueId?: string): Promise<TvDisplayDocument[]> {
    const filter: FilterQuery<TvDisplayDocument> = { revoked: false };
    if (venueId && Types.ObjectId.isValid(venueId)) {
      filter.venueId = new Types.ObjectId(venueId);
    }
    return this.find(filter, { deviceTokenHash: 0 }, { sort: { pairedAt: -1 } });
  }

  async findByIdForTenant(id: string): Promise<TvDisplayDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return this.findOne({ _id: new Types.ObjectId(id), revoked: false }, { deviceTokenHash: 0 });
  }

  async updateDisplayForTenant(
    id: string,
    update: Record<string, unknown>,
  ): Promise<TvDisplayDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return this.findOneAndUpdate({ _id: new Types.ObjectId(id), revoked: false }, update, {
      new: true,
      projection: { deviceTokenHash: 0 },
    });
  }

  async revokeDisplayForTenant(id: string): Promise<TvDisplayDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return this.findOneAndUpdate(
      { _id: new Types.ObjectId(id), revoked: false },
      { $set: { revoked: true } },
      { new: true, projection: { deviceTokenHash: 0 } },
    );
  }

  // Device-guard-only cross-tenant auth lookup
  async findActiveByTokenHash(tokenHash: string): Promise<TvDisplayDocument | null> {
    return this.model
      .findOne({ deviceTokenHash: tokenHash, revoked: false }, null, this.bypassOptions)
      .exec();
  }

  async touchLastSeen(displayId: string | Types.ObjectId): Promise<void> {
    await this.model
      .updateOne(
        { _id: displayId },
        { $set: { lastSeenAt: new Date() } },
        this.bypassOptions as any,
      )
      .exec();
  }
}
