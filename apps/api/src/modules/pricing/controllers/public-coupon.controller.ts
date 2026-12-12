import { Controller, Post, Body, BadRequestException, NotFoundException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../../common/decorators/public.decorator';
import { Coupon, CouponDocument } from '../schemas/coupon.schema';
import { Ground, GroundDocument } from '../../venues/schemas/ground.schema';
import { Venue, VenueDocument } from '../../venues/schemas/venue.schema';
import { ValidateCouponDto } from '../dto/validate-coupon.dto';
import { CouponDiscountType } from '@turfhub/shared';

@ApiTags('Coupons')
@Controller('coupons')
export class PublicCouponController {
  constructor(
    @InjectModel(Coupon.name) private readonly couponModel: Model<CouponDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
  ) {}

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('validate')
  @ApiOperation({ summary: 'Validate coupon and calculate integer paise discount' })
  @ApiResponse({ status: 200, description: 'Coupon is valid and discount calculated' })
  async validateCoupon(@Body() dto: ValidateCouponDto) {
    let tenantId: Types.ObjectId | null = null;
    if (dto.groundId) {
      if (!Types.ObjectId.isValid(dto.groundId)) {
        throw new BadRequestException({ code: 'INVALID_GROUND_ID', message: 'Invalid ground ID' });
      }
      const ground = await this.groundModel.findById(dto.groundId, null, {
        bypassTenantGuard: true,
      });
      if (ground) tenantId = ground.tenantId;
    } else if (dto.venueId) {
      if (!Types.ObjectId.isValid(dto.venueId)) {
        throw new BadRequestException({ code: 'INVALID_VENUE_ID', message: 'Invalid venue ID' });
      }
      const venue = await this.venueModel.findById(dto.venueId, null, { bypassTenantGuard: true });
      if (venue) tenantId = venue.tenantId;
    }

    if (!tenantId) {
      throw new NotFoundException({
        code: 'COUPON_SCOPE_NOT_FOUND',
        message: 'A valid venue or ground is required to validate this coupon.',
      });
    }

    const query: any = {
      code: dto.code.trim().toUpperCase(),
      active: true,
      tenantId,
    };

    const coupon = await this.couponModel.findOne(query, null, { bypassTenantGuard: true });
    if (!coupon) {
      throw new NotFoundException({
        code: 'COUPON_NOT_FOUND',
        message: 'Coupon code is invalid or has expired',
      });
    }

    const now = new Date();
    if (now < coupon.validFrom || now > coupon.validTo) {
      throw new BadRequestException({
        code: 'COUPON_EXPIRED',
        message: 'This coupon has expired',
      });
    }

    if (coupon.usedCount >= coupon.usageLimit) {
      throw new BadRequestException({
        code: 'COUPON_USAGE_LIMIT_REACHED',
        message: 'This coupon has reached its maximum usage limit',
      });
    }

    if (dto.totalPaise < coupon.minOrderPaise) {
      throw new BadRequestException({
        code: 'MIN_ORDER_NOT_MET',
        message: `Minimum order of ₹${Math.round(coupon.minOrderPaise / 100)} required to use this coupon`,
      });
    }

    let discountPaise = 0;
    if (coupon.discountType === CouponDiscountType.FLAT_PAISE) {
      discountPaise = Math.min(coupon.discountValue, dto.totalPaise);
    } else if (coupon.discountType === CouponDiscountType.PERCENTAGE) {
      discountPaise = Math.round((dto.totalPaise * coupon.discountValue) / 100);
      if (coupon.maxDiscountPaise && coupon.maxDiscountPaise > 0) {
        discountPaise = Math.min(discountPaise, coupon.maxDiscountPaise);
      }
    }

    const discountedTotalPaise = Math.max(0, dto.totalPaise - discountPaise);

    return {
      valid: true,
      code: coupon.code,
      discountType: coupon.discountType,
      discountPaise,
      discountedTotalPaise,
      minOrderPaise: coupon.minOrderPaise,
    };
  }
}
