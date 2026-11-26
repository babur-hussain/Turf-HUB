import { describe, it, expect } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { AppValidationPipe } from '../../src/common/pipes/validation.pipe';
import { CreateBookingDto } from '../../src/modules/bookings/dto/create-booking.dto';
import { CreateVenueDto } from '../../src/modules/venues/dto/venue.dto';
import { RegisterTenantDto } from '../../src/modules/tenants/dto/register-tenant.dto';
import { UpdateProfileDto } from '../../src/modules/users/dto/update-profile.dto';

describe('Security: Mass Assignment & Strict Whitelist Enforcement', () => {
  const pipe = new AppValidationPipe();

  it('1. Rejects injected privileged fields in CreateBookingDto (roles, tenantId, status, platformFeePaise)', async () => {
    const maliciousPayload = {
      groundId: '507f1f77bcf86cd799439011',
      slotIds: ['507f1f77bcf86cd799439012'],
      // Injected fields:
      roles: ['ADMIN'],
      tenantId: '507f1f77bcf86cd799439099',
      status: 'CONFIRMED',
      platformFeePaise: 0,
      totalPaise: 1,
    };

    await expect(
      pipe.transform(maliciousPayload, {
        type: 'body',
        metatype: CreateBookingDto,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('2. Rejects injected commissionBps or verified status in RegisterTenantDto', async () => {
    const maliciousPayload = {
      businessName: 'Hacker Turf',
      businessType: 'INDIVIDUAL',
      slug: 'hacker-turf',
      ownerPhone: '+919999999999',
      // Injected fields:
      commissionBps: 0,
      isVerified: true,
      roles: ['ADMIN'],
      status: 'APPROVED',
    };

    await expect(
      pipe.transform(maliciousPayload, {
        type: 'body',
        metatype: RegisterTenantDto,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('3. Rejects injected approvalStatus in CreateVenueDto', async () => {
    const maliciousPayload = {
      name: 'Rooftop Arena',
      city: 'Bengaluru',
      locality: 'Indiranagar',
      address: '100ft Road',
      // Injected fields:
      status: 'APPROVED',
      rating: 5,
      tenantId: '507f1f77bcf86cd799439099',
    };

    await expect(
      pipe.transform(maliciousPayload, {
        type: 'body',
        metatype: CreateVenueDto,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('4. Rejects injected roles or isSuperAdmin in UpdateProfileDto', async () => {
    const maliciousPayload = {
      name: 'Attacker Name',
      // Injected fields:
      roles: ['ADMIN'],
      isSuperAdmin: true,
      emailVerified: true,
    };

    await expect(
      pipe.transform(maliciousPayload, {
        type: 'body',
        metatype: UpdateProfileDto,
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
