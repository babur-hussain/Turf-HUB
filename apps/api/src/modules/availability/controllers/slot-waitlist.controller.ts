import { Controller, Get, Post, Delete, Param, Req, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { SlotWaitlistService } from '../services/slot-waitlist.service';

@ApiTags('Slot Waitlist')
@ApiBearerAuth('firebase-auth')
@Controller('venues')
export class SlotWaitlistController {
  constructor(private readonly waitlistService: SlotWaitlistService) {}

  @Get(':venueId/waitlist')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({ summary: 'List slot IDs waitlisted by the current player at this venue' })
  @ApiResponse({ status: 200, description: 'Waitlisted slot IDs for current user' })
  async getMyWaitlist(@Req() req: any, @Param('venueId') venueId: string) {
    const userId = req.user.userId;
    return this.waitlistService.getMyWaitlistForVenue(userId, venueId);
  }

  @Post(':venueId/slots/:slotId/waitlist')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'Join release alert waitlist for a held or booked slot' })
  @ApiResponse({ status: 200, description: 'Waitlist entry joined' })
  async joinWaitlist(
    @Req() req: any,
    @Param('venueId') venueId: string,
    @Param('slotId') slotId: string,
  ) {
    const userId = req.user.userId;
    return this.waitlistService.joinWaitlist(userId, venueId, slotId);
  }

  @Delete(':venueId/slots/:slotId/waitlist')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'Leave slot release waitlist' })
  @ApiResponse({ status: 200, description: 'Waitlist entry removed' })
  async leaveWaitlist(
    @Req() req: any,
    @Param('venueId') venueId: string,
    @Param('slotId') slotId: string,
  ) {
    const userId = req.user.userId;
    return this.waitlistService.leaveWaitlist(userId, venueId, slotId);
  }
}
