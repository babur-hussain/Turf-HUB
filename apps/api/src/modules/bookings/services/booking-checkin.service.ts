import { Injectable, BadRequestException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { BookingDocument } from '../schemas/booking.schema';

export interface QrCheckinPayload {
  bookingId: string;
  bookingCode: string;
  exp: number; // Unix seconds
  sig: string;
}

@Injectable()
export class BookingCheckinService {
  private readonly checkinSecret: string;
  private readonly checkinOpenMinutes: number;

  constructor(@Optional() private readonly configService?: ConfigService) {
    const configured = this.configService?.get<string>('CHECKIN_SECRET');
    if (configured && configured.length >= 16) {
      this.checkinSecret = configured;
    } else if (process.env.NODE_ENV === 'production') {
      throw new Error('CHECKIN_SECRET env variable (>= 16 chars) is required in production.');
    } else {
      // Ephemeral per-process fallback for non-production/tests without env secret
      this.checkinSecret = crypto.randomBytes(32).toString('hex');
    }
    this.checkinOpenMinutes = Number(this.configService?.get('CHECKIN_OPEN_MINUTES')) || 30;
  }

  /**
   * Generates a signed QR payload for a booking.
   */
  generateQrPayload(booking: BookingDocument): {
    payload: QrCheckinPayload;
    qrString: string;
  } {
    const bookingId = booking._id.toString();
    const bookingCode = booking.bookingCode;
    // Expiration: booking endTime + 2 hours (in seconds)
    const exp = Math.floor(booking.endTime.getTime() / 1000) + 2 * 3600;

    const dataToSign = `${bookingId}:${bookingCode}:${exp}`;
    const sig = crypto.createHmac('sha256', this.checkinSecret).update(dataToSign).digest('hex');

    const payload: QrCheckinPayload = {
      bookingId,
      bookingCode,
      exp,
      sig,
    };

    return {
      payload,
      qrString: JSON.stringify(payload),
    };
  }

  /**
   * Verifies the HMAC signature in constant time.
   */
  verifySignature(payload: QrCheckinPayload): boolean {
    const { bookingId, bookingCode, exp, sig } = payload;
    if (!bookingId || !bookingCode || !exp || !sig) {
      return false;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (exp < nowSec) {
      return false; // Token expired
    }

    const dataToSign = `${bookingId}:${bookingCode}:${exp}`;
    const expectedSig = crypto
      .createHmac('sha256', this.checkinSecret)
      .update(dataToSign)
      .digest('hex');

    try {
      const sigBuf = Buffer.from(sig, 'hex');
      const expectedBuf = Buffer.from(expectedSig, 'hex');
      if (sigBuf.length !== expectedBuf.length) {
        return false;
      }
      return crypto.timingSafeEqual(sigBuf, expectedBuf);
    } catch {
      return false;
    }
  }

  /**
   * Validates whether check-in is allowed at the current time for this booking.
   * Window: from (startTime - checkinOpenMinutes) until endTime.
   */
  validateCheckinWindow(booking: BookingDocument, now = new Date()): void {
    const openTime = new Date(booking.startTime.getTime() - this.checkinOpenMinutes * 60000);
    const closeTime = booking.endTime;

    if (now < openTime) {
      const minutesUntilOpen = Math.ceil((openTime.getTime() - now.getTime()) / 60000);
      throw new BadRequestException({
        code: 'CHECKIN_NOT_OPEN',
        message: `Check-in opens ${this.checkinOpenMinutes} minutes before booking start time. Opens in ${minutesUntilOpen} minute(s).`,
      });
    }

    if (now > closeTime) {
      throw new BadRequestException({
        code: 'CHECKIN_WINDOW_EXPIRED',
        message: 'Check-in window has expired as the booking slot has ended.',
      });
    }
  }
}
