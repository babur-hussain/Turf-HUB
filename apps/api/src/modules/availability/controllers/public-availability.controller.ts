import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  Req,
  Sse,
  UseInterceptors,
  MessageEvent,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { Observable } from 'rxjs';
import { Public } from '../../../common/decorators/public.decorator';
import { OptionalAuthInterceptor } from '../../../common/interceptors/optional-auth.interceptor';
import { AvailabilityService } from '../services/availability.service';
import { BookingQuoteService } from '../services/booking-quote.service';
import { AvailabilityStreamService } from '../services/availability-stream.service';
import {
  DayAvailabilityQueryDto,
  RangeAvailabilityQueryDto,
  QuoteRequestDto,
  DayAvailabilityResponseDto,
  RangeAvailabilityResponseDto,
} from '../dto/availability.dto';

@ApiTags('Public Venues - Availability & Quotes')
@Controller('venues')
@Public()
export class PublicAvailabilityController {
  constructor(
    private readonly availabilityService: AvailabilityService,
    private readonly quoteService: BookingQuoteService,
    private readonly streamService: AvailabilityStreamService,
  ) {}

  @Get(':venueId/availability')
  @UseInterceptors(OptionalAuthInterceptor)
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  @ApiOperation({
    summary: 'Get venue day availability per ground',
    description:
      'Returns all discrete slots for the requested date with status mapped to AVAILABLE, UNAVAILABLE, PAST, TOO_SOON, or HELD_BY_YOU (if authenticated). Cached for 10s.',
  })
  @ApiParam({ name: 'venueId', example: '6b033f3f7d1f10dac751f46c' })
  @ApiResponse({ status: 200, type: DayAvailabilityResponseDto })
  async getDayAvailability(
    @Param('venueId') venueId: string,
    @Query() query: DayAvailabilityQueryDto,
    @Req() req: Request,
  ): Promise<DayAvailabilityResponseDto> {
    const userId = (req as any).user?.userId;
    return this.availabilityService.getVenueDayAvailability(
      venueId,
      query.date,
      query.sport,
      query.groundId,
      userId,
    );
  }

  @Get(':venueId/availability/range')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({
    summary: 'Get range calendar availability (max 14 days)',
    description:
      'Compact date-picker availability summary: count of available slots and starting price per ground per day.',
  })
  @ApiParam({ name: 'venueId', example: '6b033f3f7d1f10dac751f46c' })
  @ApiResponse({ status: 200, type: RangeAvailabilityResponseDto })
  async getRangeAvailability(
    @Param('venueId') venueId: string,
    @Query() query: RangeAvailabilityQueryDto,
  ): Promise<RangeAvailabilityResponseDto> {
    return this.availabilityService.getVenueRangeAvailability(venueId, query.from, query.to);
  }

  @Post(':venueId/grounds/:groundId/quote')
  @UseInterceptors(OptionalAuthInterceptor)
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({
    summary: 'Request price quote for slots or date/time',
    description:
      'Pure validation and calculation without side effects. Validates contiguity, advance booking days, cutoff minutes, and returns frozen price quote.',
  })
  @ApiParam({ name: 'venueId', example: '6b033f3f7d1f10dac751f46c' })
  @ApiParam({ name: 'groundId', example: '6b033f3f7d1f10dac751f46d' })
  @ApiResponse({ status: 200, description: 'Player-facing booking quote' })
  async getQuote(
    @Param('venueId') _venueId: string,
    @Param('groundId') groundId: string,
    @Body() body: QuoteRequestDto,
    @Req() req: Request,
  ) {
    const userId = (req as any).user?.userId;
    return this.quoteService.quoteForPlayer(groundId, body, userId);
  }

  @Get(':venueId/popular-times')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({
    summary: 'Get 60-day average booked slot ratio by hour',
    description: 'Returns hourly occupancy ratio between 0.0 and 1.0 cached for 6 hours.',
  })
  @ApiParam({ name: 'venueId', example: '6b033f3f7d1f10dac751f46c' })
  async getPopularTimes(@Param('venueId') venueId: string) {
    return this.availabilityService.getPopularTimes(venueId);
  }

  @Sse(':venueId/availability/stream')
  @ApiOperation({
    summary: 'Live availability updates via Server-Sent Events (SSE)',
    description:
      'Connects client to real-time slot state changes published by Redis Pub/Sub for the requested date. Includes 25s heartbeats.',
  })
  @ApiParam({ name: 'venueId', example: '6b033f3f7d1f10dac751f46c' })
  streamAvailability(
    @Param('venueId') venueId: string,
    @Query('date') dateStr: string,
    @Req() req: Request,
  ): Observable<MessageEvent> {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    return this.streamService.createStream(venueId, dateStr, clientIp);
  }
}
