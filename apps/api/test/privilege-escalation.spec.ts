import { describe, it, expect } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateProfileDto } from '../src/modules/users/dto/update-profile.dto';
import { AppValidationPipe } from '../src/common/pipes/validation.pipe';
import { BadRequestException } from '@nestjs/common';

describe('Privilege Escalation Prevention', () => {
  const pipe = new AppValidationPipe();

  it('rejects attempt to escalate roles via profile update payload', async () => {
    const maliciousPayload = {
      name: 'Hacker',
      roles: ['ADMIN'],
      memberships: [{ tenantId: '123', role: 'OWNER' }],
      status: 'ACTIVE',
      tenantId: '123',
    };

    // class-validator directly
    const dto = plainToInstance(UpdateProfileDto, maliciousPayload);
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });

    expect(errors.length).toBeGreaterThan(0);
    const propertyNames = errors.map(e => e.property);
    expect(propertyNames).toContain('roles');
  });

  it('AppValidationPipe throws 400 BadRequestException with VALIDATION_FAILED on unauthorized fields', async () => {
    const maliciousPayload = {
      name: 'Valid Name',
      isAdmin: true,
      roles: ['ADMIN'],
    };

    try {
      await pipe.transform(maliciousPayload, {
        type: 'body',
        metatype: UpdateProfileDto,
      });
      expect.fail('Validation should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(BadRequestException);
      const res = err.getResponse();
      expect(res.code).toBe('VALIDATION_FAILED');
      expect(res.details.some((d: string) => d.includes('should not exist') || d.includes('roles'))).toBe(true);
    }
  });

  it('accepts strictly whitelisted profile fields', async () => {
    const validPayload = {
      name: 'Valid Player',
      preferredSports: ['FOOTBALL', 'BADMINTON'],
      preferredCity: 'Mumbai',
    };

    const transformed = await pipe.transform(validPayload, {
      type: 'body',
      metatype: UpdateProfileDto,
    });

    expect(transformed).toBeDefined();
    expect(transformed.name).toBe('Valid Player');
    expect(transformed.preferredCity).toBe('Mumbai');
    expect(transformed.preferredSports).toEqual(['FOOTBALL', 'BADMINTON']);
  });
});
