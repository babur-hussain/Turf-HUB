import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../../common/decorators/public.decorator';
import { SportType, VENUE_AMENITIES, CANCELLATION_PRESETS } from '@turfhub/shared';
import { VenueRepository } from '../repositories/venue.repository';

@ApiTags('Meta')
@Controller('meta')
export class MetaController {
  constructor(private readonly venueRepo: VenueRepository) {}

  @Public()
  @Get('sports')
  @ApiOperation({ summary: 'Get list of supported sports' })
  @ApiResponse({ status: 200, description: 'List of sports' })
  @Header('Cache-Control', 'public, max-age=3600')
  getSports() {
    return Object.values(SportType).map(sport => ({
      key: sport,
      name: sport.charAt(0) + sport.slice(1).toLowerCase(),
    }));
  }

  @Public()
  @Get('amenities')
  @ApiOperation({ summary: 'Get standard venue amenities list' })
  @ApiResponse({ status: 200, description: 'List of amenities' })
  @Header('Cache-Control', 'public, max-age=3600')
  getAmenities() {
    return VENUE_AMENITIES.map(amenity => ({
      key: amenity,
      name: amenity
        .split('_')
        .map(w => w.charAt(0) + w.slice(1).toLowerCase())
        .join(' '),
    }));
  }

  @Public()
  @Get('cities')
  @ApiOperation({ summary: 'Get distinct cities with live venues' })
  @ApiResponse({ status: 200, description: 'List of cities with live venues' })
  @Header('Cache-Control', 'public, max-age=300')
  async getCities() {
    const cities = await this.venueRepo.getDistinctLiveCities();
    return cities;
  }

  @Public()
  @Get('cancellation-presets')
  @ApiOperation({ summary: 'Get standard cancellation policy presets' })
  @ApiResponse({ status: 200, description: 'Cancellation presets' })
  @Header('Cache-Control', 'public, max-age=3600')
  getCancellationPresets() {
    return Object.values(CANCELLATION_PRESETS);
  }

  @Public()
  @Get('config')
  @ApiOperation({ summary: 'Get mobile app version policy and platform config' })
  @ApiResponse({ status: 200, description: 'Platform configuration and app version policy' })
  @Header('Cache-Control', 'public, max-age=300')
  getConfig() {
    return {
      minVersion: {
        player: { ios: '1.0.0', android: '1.0.0' },
        owner: { ios: '1.0.0', android: '1.0.0' },
      },
      recommendedVersion: {
        player: { ios: '1.0.0', android: '1.0.0' },
        owner: { ios: '1.0.0', android: '1.0.0' },
      },
      storeUrls: {
        player: {
          ios: 'https://apps.apple.com/app/turfhub-sports/id0000000000',
          android: 'https://play.google.com/store/apps/details?id=com.turfhub.player',
        },
        owner: {
          ios: 'https://apps.apple.com/app/turfhub-partner/id0000000000',
          android: 'https://play.google.com/store/apps/details?id=com.turfhub.owner',
        },
      },
      maintenanceMode: false,
      disabledCities: [],
    };
  }
}
