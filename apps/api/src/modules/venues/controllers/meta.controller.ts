import { Controller, Get, Header, Optional } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../../common/decorators/public.decorator';
import { SportType, VENUE_AMENITIES, CANCELLATION_PRESETS } from '@turfhub/shared';
import { buildSportCatalogue, defaultPackRegistry } from '@turfhub/scoring-engine';
import { AdminSettingsService } from '../../admin/services/admin-settings.service';
import { VenueRepository } from '../repositories/venue.repository';

@ApiTags('Meta')
@Throttle({ default: { limit: 60, ttl: 60000 } })
@Controller('meta')
export class MetaController {
  constructor(
    private readonly venueRepo: VenueRepository,
    @Optional() private readonly adminSettings?: AdminSettingsService,
  ) {}

  @Public()
  @Get('sports')
  @ApiOperation({
    summary: 'Get extended sport catalogue, scoring packs, depths, labels and stat definitions',
  })
  @ApiResponse({
    status: 200,
    description: 'Extended sport catalogue with scoring registry metadata',
  })
  @Header('Cache-Control', 'public, max-age=300')
  async getSports() {
    const disabledPacks = this.adminSettings
      ? await this.adminSettings.getDisabledPacksSet()
      : new Set<string>();
    const sportKeys = [...Object.values(SportType), 'CUSTOM_POINTS'];
    return buildSportCatalogue(defaultPackRegistry, sportKeys, { disabledPacks });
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
  async getConfig() {
    const maintenanceMode = this.adminSettings
      ? await this.adminSettings.isMaintenanceMode()
      : false;
    const playerIosId = process.env.APP_STORE_PLAYER_ID || '0000000000';
    const ownerIosId = process.env.APP_STORE_OWNER_ID || '0000000000';
    const playerIosUrl = `https://apps.apple.com/app/turf-host/id${playerIosId}`;
    const playerAndroidUrl = 'https://play.google.com/store/apps/details?id=com.turfhost.app';
    const ownerIosUrl = `https://apps.apple.com/app/turfhub-partner/id${ownerIosId}`;
    const ownerAndroidUrl = 'https://play.google.com/store/apps/details?id=com.turfhub.owner';

    const minIos = process.env.PLAYER_MIN_IOS_VERSION || '1.0.0';
    const minAndroid = process.env.PLAYER_MIN_ANDROID_VERSION || '1.0.0';
    const latestIos = process.env.PLAYER_LATEST_IOS_VERSION || '1.0.5';
    const latestAndroid = process.env.PLAYER_LATEST_ANDROID_VERSION || '1.0.5';

    return {
      minVersion: {
        player: { ios: minIos, android: minAndroid },
        owner: { ios: '1.0.0', android: '1.0.0' },
      },
      recommendedVersion: {
        player: { ios: latestIos, android: latestAndroid },
        owner: { ios: '1.0.0', android: '1.0.0' },
      },
      minSupportedVersion: {
        ios: minIos,
        android: minAndroid,
      },
      latestVersion: {
        ios: latestIos,
        android: latestAndroid,
      },
      storeUrls: {
        appStore: playerIosUrl,
        playStore: playerAndroidUrl,
        player: {
          ios: playerIosUrl,
          android: playerAndroidUrl,
        },
        owner: {
          ios: ownerIosUrl,
          android: ownerAndroidUrl,
        },
      },
      maintenanceMode,
      disabledCities: [],
    };
  }
}
