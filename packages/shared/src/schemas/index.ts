import { z } from 'zod';
import { BookingStatus, PaymentStatus, SportType, UserRole } from '../constants';

export const UserRoleSchema = z.nativeEnum(UserRole);
export const BookingStatusSchema = z.nativeEnum(BookingStatus);
export const PaymentStatusSchema = z.nativeEnum(PaymentStatus);
export const SportTypeSchema = z.nativeEnum(SportType);

export const PhoneSchema = z
  .string()
  .regex(/^\+91[6-9]\d{9}$/, 'Invalid Indian mobile number. Expected format: +91XXXXXXXXXX');

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const MoneyAmountSchema = z.object({
  amountPaise: z.number().int().nonnegative('Amount in paise must be a non-negative integer'),
});
