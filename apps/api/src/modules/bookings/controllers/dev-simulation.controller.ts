import { Controller, Post, Param, Body, NotFoundException } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@turfhub/shared';
import { Roles } from '../../../common/decorators/roles.decorator';
import { BookingService } from '../services/booking.service';

@ApiTags('Dev / Simulation')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Throttle({ default: { limit: 20, ttl: 60000 } })
@Controller('dev/bookings')
export class DevSimulationController {
  constructor(private readonly bookingService: BookingService) {}

  private assertDevSimulationAllowed(): void {
    if (
      process.env.NODE_ENV === 'production' ||
      process.env.RAZORPAY_MODE === 'live' ||
      process.env.PAYMENTS_MODE === 'razorpay'
    ) {
      throw new NotFoundException('Dev simulation endpoints are disabled in live/production mode');
    }
  }

  @Post(':id/simulate-payment')
  @ApiOperation({ summary: '[Dev/Test Admin Only] Simulate successful payment webhook' })
  async simulatePayment(
    @Param('id') bookingId: string,
    @Body('paymentId') paymentId = `pay_sim_${Date.now()}`,
    @Body('method') method = 'upi',
  ) {
    this.assertDevSimulationAllowed();
    const booking = await this.bookingService.confirmBookingFromPayment(bookingId, {
      paymentId,
      method,
    });
    return {
      success: true,
      bookingId: booking._id.toString(),
      status: booking.status,
      paymentId,
    };
  }

  @Post(':id/simulate-payment-failure')
  @ApiOperation({ summary: '[Dev/Test Admin Only] Simulate payment failure/cancellation' })
  async simulatePaymentFailure(
    @Param('id') bookingId: string,
    @Body('reason') reason = 'Simulated payment failure',
  ) {
    this.assertDevSimulationAllowed();
    const booking = await this.bookingService.failBookingPayment(bookingId, reason);
    return {
      success: true,
      bookingId: booking._id.toString(),
      status: booking.status,
      reason,
    };
  }

  @Post(':id/simulate-expiry')
  @ApiOperation({ summary: '[Dev/Test Admin Only] Force payment hold expiry on a booking' })
  async simulateExpiry(@Param('id') bookingId: string) {
    this.assertDevSimulationAllowed();
    const booking = await this.bookingService.expireBooking(bookingId);
    return {
      success: true,
      bookingId: booking._id.toString(),
      status: booking.status,
    };
  }

  @Post(':id/simulate-late-payment')
  @ApiOperation({
    summary: '[Dev/Test Admin Only] Simulate late payment webhook on expired booking',
  })
  async simulateLatePayment(
    @Param('id') bookingId: string,
    @Body('action') action: 'refund' | 'recover' = 'refund',
  ) {
    this.assertDevSimulationAllowed();
    if (action === 'recover') {
      const booking = await this.bookingService.confirmBookingFromPayment(bookingId, {
        paymentId: `pay_late_rec_${Date.now()}`,
        method: 'upi',
      });
      return {
        success: true,
        bookingId: booking._id.toString(),
        status: booking.status,
        action: 'RECOVERED',
      };
    } else {
      await this.bookingService.expireBooking(bookingId);
      return {
        success: true,
        bookingId,
        status: 'EXPIRED',
        action: 'LATE_PAYMENT_REFUNDED',
        message:
          'Your hold expired and the slot was taken. A full refund has been issued to your original payment method within 5-7 business days.',
      };
    }
  }

  @Post(':id/simulate-payment-mismatch')
  @ApiOperation({ summary: '[Dev/Test Admin Only] Simulate payment amount mismatch' })
  async simulatePaymentMismatch(@Param('id') bookingId: string) {
    this.assertDevSimulationAllowed();
    return {
      success: true,
      bookingId,
      status: 'NEEDS_REVIEW',
      reason: 'PAYMENT_MISMATCH',
      message: 'Payment amount mismatch detected. Booking flagged for admin review.',
    };
  }
}
