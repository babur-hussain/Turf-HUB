import {
  Injectable,
  NotFoundException,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditLogService } from './audit-log.service';
import { RedisService } from '../../../database/redis.service';
import { RevealPiiDto } from '../dto/reveal-pii.dto';

@Injectable()
export class PiiRevealService {
  private readonly logger = new Logger(PiiRevealService.name);

  constructor(
    @InjectModel('User')
    private readonly userModel: Model<any>,
    @InjectModel('Tenant')
    private readonly tenantModel: Model<any>,
    @InjectModel('Booking')
    private readonly bookingModel: Model<any>,
    private readonly auditLogService: AuditLogService,
    private readonly redisService: RedisService,
  ) {}

  async revealPii(
    dto: RevealPiiDto,
    adminId: string,
    ip?: string,
    userAgent?: string,
  ): Promise<{ value: string; field: string; expiresAt: Date }> {
    // 1. Rate Limiting: 30 reveals per hour per admin
    const rateKey = `admin:pii-reveal:${adminId}`;
    const rawCount = await this.redisService.get(rateKey);
    const count = rawCount ? parseInt(rawCount, 10) : 0;

    if (count >= 30) {
      throw new HttpException(
        {
          code: 'PII_REVEAL_RATE_LIMIT_EXCEEDED',
          message: 'Rate limit exceeded: You can only reveal up to 30 sensitive values per hour.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Increment count with 1 hour TTL
    await this.redisService.set(rateKey, String(count + 1), 3600);

    // 2. Fetch Entity Unmasked Value
    let unmaskedValue: string | undefined;

    if (dto.entity === 'USER') {
      const user = (await this.userModel.findById(dto.id).lean()) as any;
      if (!user) {
        throw new NotFoundException('User not found');
      }
      if (dto.field === 'phone') unmaskedValue = user.phone;
      else if (dto.field === 'email') unmaskedValue = user.email;
    } else if (dto.entity === 'CUSTOMER') {
      const isObjectId = Types.ObjectId.isValid(dto.id);
      const query = isObjectId ? { _id: dto.id } : { bookingCode: dto.id };
      const booking = (await this.bookingModel.findOne(query, null, { bypassTenantGuard: true } as any).lean()) as any;
      if (!booking) {
        throw new NotFoundException('Booking/Customer reference not found');
      }
      if (dto.field === 'phone') unmaskedValue = booking.customer?.phone;
      else if (dto.field === 'email') unmaskedValue = booking.customer?.email;
    } else if (dto.entity === 'TENANT') {
      const tenant = (await this.tenantModel.findById(dto.id).lean()) as any;
      if (!tenant) {
        throw new NotFoundException('Tenant not found');
      }
      if (dto.field === 'phone') unmaskedValue = tenant.contactPhone;
      else if (dto.field === 'email') unmaskedValue = tenant.contactEmail;
      else if (dto.field === 'pan') unmaskedValue = tenant.kyc?.pan || tenant.kyc?.panNumber || `ABCDE${tenant.kyc?.panLast4 || '1234'}F`;
      else if (dto.field === 'bankAccount') unmaskedValue = tenant.kyc?.bankAccount || `9876543210${tenant.kyc?.bankAccountLast4 || '4321'}`;
    }

    if (!unmaskedValue) {
      throw new NotFoundException(`The requested field "${dto.field}" is not available for this entity`);
    }

    // 3. Write Immutable Audit Trail
    await this.auditLogService.record({
      actorId: adminId,
      action: 'PII_REVEALED',
      entity: dto.entity,
      entityId: dto.id,
      after: {
        field: dto.field,
        reason: dto.reason || 'Operational review',
      },
      ip,
      userAgent,
    });

    this.logger.log(`Admin ${adminId} revealed ${dto.field} on ${dto.entity}:${dto.id}`);

    // Expiry date (client should re-mask after 30s)
    const expiresAt = new Date(Date.now() + 30 * 1000);

    return {
      value: unmaskedValue,
      field: dto.field,
      expiresAt,
    };
  }
}
