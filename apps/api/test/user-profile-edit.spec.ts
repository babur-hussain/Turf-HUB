import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Types } from 'mongoose';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UsersService } from '../src/modules/users/users.service';
import { UpdateProfileDto } from '../src/modules/users/dto/update-profile.dto';
import { UserRepository } from '../src/modules/users/repositories/user.repository';

describe('UsersService & UpdateProfileDto Complete Profile Editing', () => {
  const userId = new Types.ObjectId().toHexString();
  let userRepo: any;
  let userCache: any;
  let service: UsersService;

  beforeEach(() => {
    userRepo = {
      findById: vi.fn().mockResolvedValue({
        id: new Types.ObjectId(userId),
        firebaseUid: 'fb-uid-profile-1',
        name: 'Aarav Patel',
        phone: '+919876543210',
        email: undefined,
        roles: ['PLAYER'],
        memberships: [],
        status: 'ACTIVE',
        preferredSports: ['CRICKET'],
        preferredCity: 'Betul',
        whatsappConsent: { granted: false },
        favoriteVenueIds: [],
      }),
      findByPhone: vi.fn().mockResolvedValue(null),
      findByEmail: vi.fn().mockResolvedValue(null),
      updateProfile: vi.fn().mockImplementation(async (_id: string, dto: any) => ({
        id: new Types.ObjectId(userId),
        firebaseUid: 'fb-uid-profile-1',
        name: dto.name ?? 'Aarav Patel',
        phone: dto.phone ?? '+919876543210',
        email: dto.email,
        avatarUrl: dto.avatarUrl,
        bio: dto.bio,
        roles: ['PLAYER'],
        memberships: [],
        status: 'ACTIVE',
        preferredSports: dto.preferredSports ?? ['CRICKET'],
        preferredCity: dto.preferredCity ?? 'Betul',
        area: dto.area,
        dateOfBirth: dto.dateOfBirth,
        gender: dto.gender,
        skillLevel: dto.skillLevel,
        playingPosition: dto.playingPosition,
        jerseyNumber: dto.jerseyNumber,
        preferredTimeSlot: dto.preferredTimeSlot,
        emergencyContactName: dto.emergencyContactName,
        emergencyContactPhone: dto.emergencyContactPhone,
        locale: dto.locale ?? 'en',
        whatsappConsent: { granted: true },
        favoriteVenueIds: [],
      })),
    };
    userCache = {
      invalidate: vi.fn().mockResolvedValue(undefined),
    };
    service = new UsersService(userRepo, userCache, {} as any, {} as any, {} as any, {} as any);
  });

  it('updates all whitelisted player profile fields and normalizes preferredSports and email', async () => {
    const result = await service.updateProfile(userId, {
      name: '  Aarav Verma  ',
      email: '  Aarav@Example.com ',
      avatarUrl: 'avatar:striker',
      bio: 'Weekend 7v7 midfielder & box cricket opener',
      preferredSports: ['cricket', 'FOOTBALL', 'cricket'],
      preferredCity: 'Bengaluru',
      area: 'Indiranagar',
      dateOfBirth: '1999-05-14',
      gender: 'MALE',
      skillLevel: 'COMPETITIVE',
      playingPosition: 'All-Rounder',
      jerseyNumber: 7,
      preferredTimeSlot: 'EVENING',
      emergencyContactName: 'Rohan Verma',
      emergencyContactPhone: '+919811122233',
      locale: 'hi',
    });

    expect(userRepo.updateProfile).toHaveBeenCalledWith(
      userId,
      expect.objectContaining({
        name: 'Aarav Verma',
        email: 'aarav@example.com',
        avatarUrl: 'avatar:striker',
        preferredSports: ['CRICKET', 'FOOTBALL'],
        preferredCity: 'Bengaluru',
        area: 'Indiranagar',
        jerseyNumber: 7,
        locale: 'hi',
      }),
    );
    expect(userCache.invalidate).toHaveBeenCalledWith('fb-uid-profile-1');
    expect(result.name).toBe('Aarav Verma');
    expect(result.jerseyNumber).toBe(7);
    expect(result.locale).toBe('hi');
  });

  it('rejects whitespace-only display name and future dateOfBirth', async () => {
    await expect(service.updateProfile(userId, { name: '   ' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.updateProfile(userId, { dateOfBirth: '2999-01-01' })).rejects.toThrow(
      BadRequestException,
    );
    expect(userRepo.updateProfile).not.toHaveBeenCalled();
  });

  it('prevents overwriting an existing email and detects duplicate email', async () => {
    userRepo.findByEmail.mockResolvedValueOnce({
      id: new Types.ObjectId(),
      email: 'taken@example.com',
    });
    await expect(service.updateProfile(userId, { email: 'taken@example.com' })).rejects.toThrow(
      ConflictException,
    );

    userRepo.findById.mockResolvedValueOnce({
      id: new Types.ObjectId(userId),
      email: 'verified@example.com',
    });
    await expect(service.updateProfile(userId, { email: 'other@example.com' })).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('validates DTO constraints (invalid jersey number, gender, avatarUrl)', async () => {
    const invalidDto = plainToInstance(UpdateProfileDto, {
      jerseyNumber: 150,
      gender: 'ALIEN',
      avatarUrl: 'javascript:alert(1)',
      dateOfBirth: '14-05-1999',
    });
    const errors = await validate(invalidDto);
    const props = errors.map(e => e.property);
    expect(props).toContain('jerseyNumber');
    expect(props).toContain('gender');
    expect(props).toContain('avatarUrl');
    expect(props).toContain('dateOfBirth');

    const validDto = plainToInstance(UpdateProfileDto, {
      name: 'Riya Kapoor',
      jerseyNumber: 18,
      gender: 'FEMALE',
      skillLevel: 'PRO',
      preferredTimeSlot: 'NIGHT',
      avatarUrl: 'https://cdn.turfhub.in/u1.png',
      dateOfBirth: '1997-11-20',
      emergencyContactPhone: '+919822233344',
    });
    expect(await validate(validDto)).toHaveLength(0);
  });

  it('UserRepository.updateProfile constructs explicit $set/$unset without leaking unknown fields', async () => {
    const findByIdAndUpdate = vi.fn().mockReturnValue({
      exec: vi.fn().mockResolvedValue({ id: userId }),
    });
    const repo = new UserRepository({ findByIdAndUpdate } as any);

    await repo.updateProfile(userId, {
      name: '  Kiran  ',
      bio: '',
      jerseyNumber: null,
      area: 'MP Nagar',
      roles: ['ADMIN'],
    } as any);

    expect(findByIdAndUpdate).toHaveBeenCalledWith(
      userId,
      {
        $set: { name: 'Kiran', area: 'MP Nagar' },
        $unset: { bio: 1, jerseyNumber: 1 },
      },
      { new: true },
    );
  });
});
