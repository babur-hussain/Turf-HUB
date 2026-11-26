import { Controller, Post, Param, Body } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Public } from '../../../common/decorators/public.decorator';
import { BookingService } from '../services/booking.service';

@ApiTags('Dev / Simulation')
@Controller('dev/bookings')
export class DevSimulationController {
  constructor(private readonly bookingService: BookingService) {}

  @Public()
  @Post(':id/simulate-payment')
  @ApiOperation({ summary: '[Dev/Test Only] Simulate successful payment webhook' })
  async simulatePayment(
    @Param('id') bookingId: string,
    @Body('paymentId') paymentId = `pay_sim_${Date.now()}`,
    @Body('method') method = 'upi',
  ) {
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

  @Public()
  @Post(':id/simulate-payment-failure')
  @ApiOperation({ summary: '[Dev/Test Only] Simulate payment failure/cancellation' })
  async simulatePaymentFailure(
    @Param('id') bookingId: string,
    @Body('reason') reason = 'Simulated payment failure',
  ) {
    const booking = await this.bookingService.failBookingPayment(bookingId, reason);
    return {
      success: true,
      bookingId: booking._id.toString(),
      status: booking.status,
      reason,
    };
  }

  @Public()
  @Post(':id/simulate-expiry')
  @ApiOperation({ summary: '[Dev/Test Only] Force payment hold expiry on a booking' })
  async simulateExpiry(@Param('id') bookingId: string) {
    const booking = await this.bookingService.expireBooking(bookingId);
    return {
      success: true,
      bookingId: booking._id.toString(),
      status: booking.status,
    };
  }

  @Public()
  @Post(':id/simulate-late-payment')
  @ApiOperation({ summary: '[Dev/Test Only] Simulate late payment webhook on expired booking' })
  async simulateLatePayment(
    @Param('id') bookingId: string,
    @Body('action') action: 'refund' | 'recover' = 'refund',
  ) {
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

  @Public()
  @Post(':id/simulate-payment-mismatch')
  @ApiOperation({ summary: '[Dev/Test Only] Simulate payment amount mismatch' })
  async simulatePaymentMismatch(@Param('id') bookingId: string) {
    return {
      success: true,
      bookingId,
      status: 'NEEDS_REVIEW',
      reason: 'PAYMENT_MISMATCH',
      message: 'Payment amount mismatch detected. Booking flagged for admin review.',
    };
  }
}
