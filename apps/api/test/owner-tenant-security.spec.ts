import { describe, it, expect } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateTenantDto } from '../src/modules/tenants/dto/update-tenant.dto';
import { AppValidationPipe } from '../src/common/pipes/validation.pipe';
import { BadRequestException } from '@nestjs/common';

describe('Owner Tenant Security & Privilege Protection', () => {
  const pipe = new AppValidationPipe();

  it('rejects attempt to modify commissionBps, status, kyc, or razorpay via PATCH /owner/tenant', async () => {
    const maliciousPayload = {
      businessName: 'Updated Name',
      commissionBps: 100, // Attempting to lower commission
      status: 'ACTIVE', // Attempting to self-activate
      kyc: { status: 'VERIFIED' },
      razorpay: { onboardingStatus: 'ACTIVATED' },
    };

    const dto = plainToInstance(UpdateTenantDto, maliciousPayload);
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });

    expect(errors.length).toBeGreaterThan(0);
    const forbiddenProps = errors.map(e => e.property);
    expect(forbiddenProps).toContain('commissionBps');
    expect(forbiddenProps).toContain('status');
  });

  it('AppValidationPipe throws 400 with VALIDATION_FAILED when protected fields are passed', async () => {
    const payload = {
      businessName: 'Valid Name',
      status: 'ACTIVE',
    };

    try {
      await pipe.transform(payload, {
        type: 'body',
        metatype: UpdateTenantDto,
      });
      expect.fail('Validation should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(BadRequestException);
      const res = err.getResponse();
      expect(res.code).toBe('VALIDATION_FAILED');
      expect(
        res.details.some((d: string) => d.includes('should not exist') || d.includes('status')),
      ).toBe(true);
    }
  });

  it('accepts whitelisted profile updates', async () => {
    const validPayload = {
      businessName: 'Super Turf',
      contactPhone: '+919876543210',
      contactEmail: 'contact@superturf.in',
      city: 'Pune',
      state: 'Maharashtra',
    };

    const transformed = await pipe.transform(validPayload, {
      type: 'body',
      metatype: UpdateTenantDto,
    });

    expect(transformed).toBeDefined();
    expect(transformed.businessName).toBe('Super Turf');
    expect(transformed.city).toBe('Pune');
  });
});
