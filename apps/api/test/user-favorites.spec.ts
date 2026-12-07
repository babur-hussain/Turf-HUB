import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Types } from 'mongoose';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { UsersService } from '../src/modules/users/users.service';

describe('UsersService Favorite Venues', () => {
  const userId = new Types.ObjectId().toHexString();
  const venueId = new Types.ObjectId().toHexString();

  let userRepo: any;
  let userCache: any;
  let venueModel: any;
  let service: UsersService;

  beforeEach(() => {
    userRepo = {
      findById: vi.fn().mockResolvedValue({
        id: new Types.ObjectId(userId),
        firebaseUid: 'fb-uid-1',
        favoriteVenueIds: [],
      }),
      addFavoriteVenue: vi.fn().mockResolvedValue([venueId]),
      removeFavoriteVenue: vi.fn().mockResolvedValue([]),
    };
    userCache = {
      invalidate: vi.fn().mockResolvedValue(undefined),
    };
    venueModel = {
      findOne: vi.fn().mockReturnValue({
        lean: () => ({
          exec: async () => ({ _id: new Types.ObjectId(venueId) }),
        }),
      }),
      find: vi.fn().mockReturnValue({
        lean: () => ({
          exec: async () => [
            {
              _id: new Types.ObjectId(venueId),
              slug: 'sports-arena',
              name: 'Sports Arena',
              photos: ['https://cdn.example.com/1.jpg'],
              address: { city: 'Betul', area: 'Civil Lines' },
              sports: ['CRICKET'],
              minPricePaise: 120000,
              rating: { avg: 4.8, count: 12 },
            },
          ],
        }),
      }),
    };

    service = new UsersService(
      userRepo,
      userCache,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      venueModel,
    );
  });

  it('adds a live venue to user favorites and invalidates user cache', async () => {
    const res = await service.addFavoriteVenue(userId, venueId);
    expect(res).toEqual({ favoriteVenueIds: [venueId], favorited: true });
    expect(userRepo.addFavoriteVenue).toHaveBeenCalledWith(userId, venueId);
    expect(userCache.invalidate).toHaveBeenCalledWith('fb-uid-1');
  });

  it('rejects invalid venueId format', async () => {
    await expect(service.addFavoriteVenue(userId, 'not-an-object-id')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects non-existent or non-live venue when adding favorite', async () => {
    venueModel.findOne.mockReturnValue({
      lean: () => ({
        exec: async () => null,
      }),
    });

    await expect(service.addFavoriteVenue(userId, venueId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('removes a venue from favorites and invalidates cache', async () => {
    const res = await service.removeFavoriteVenue(userId, venueId);
    expect(res).toEqual({ favoriteVenueIds: [], favorited: false });
    expect(userRepo.removeFavoriteVenue).toHaveBeenCalledWith(userId, venueId);
    expect(userCache.invalidate).toHaveBeenCalledWith('fb-uid-1');
  });

  it('returns favorite venues preserving user saved order', async () => {
    userRepo.findById.mockResolvedValue({
      id: new Types.ObjectId(userId),
      firebaseUid: 'fb-uid-1',
      favoriteVenueIds: [new Types.ObjectId(venueId)],
    });

    const res = await service.getFavoriteVenues(userId);
    expect(res.favoriteVenueIds).toEqual([venueId]);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]!.name).toBe('Sports Arena');
    expect(res.items[0]!.minPricePaise).toBe(120000);
  });
});
