import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../src/database/redis.service';
import {
  AvailabilityStreamService,
  SlotAvailabilityEvent,
} from '../src/modules/availability/services/availability-stream.service';
import { Subscription } from 'rxjs';

describe('Availability SSE Stream Service Spec', () => {
  let streamService: AvailabilityStreamService;
  let redisService: RedisService;

  beforeAll(async () => {
    const configService = new ConfigService();
    redisService = new RedisService(configService);
    streamService = new AvailabilityStreamService(redisService);
  });

  afterAll(async () => {
    await redisService.onModuleDestroy();
  });

  it('relays slot_update events matching venue and date to active subscribers', async () => {
    const venueId = 'venue_sse_test_1';
    const dateStr = '2026-11-29';
    const receivedEvents: any[] = [];

    const stream$ = streamService.createStream(venueId, dateStr, '127.0.0.1');
    const sub: Subscription = stream$.subscribe(evt => {
      receivedEvents.push(evt);
    });

    // Allow subscription connection to establish
    await new Promise(r => setTimeout(r, 50));

    // 1. Broadcast matching event
    const event1: SlotAvailabilityEvent = {
      venueId,
      groundId: 'ground_1',
      date: dateStr,
      slotId: 'slot_101',
      state: 'UNAVAILABLE',
    };
    await streamService.broadcastSlotTransition(event1);

    // 2. Broadcast event for a different date -> must be ignored by this subscriber
    const eventOtherDate: SlotAvailabilityEvent = {
      venueId,
      groundId: 'ground_1',
      date: '2026-11-30',
      slotId: 'slot_102',
      state: 'UNAVAILABLE',
    };
    await streamService.broadcastSlotTransition(eventOtherDate);

    // 3. Broadcast event for a different venue -> must be ignored
    const eventOtherVenue: SlotAvailabilityEvent = {
      venueId: 'other_venue_999',
      groundId: 'ground_1',
      date: dateStr,
      slotId: 'slot_103',
      state: 'AVAILABLE',
    };
    await streamService.broadcastSlotTransition(eventOtherVenue);

    // Wait for event delivery
    await new Promise(r => setTimeout(r, 100));

    expect(receivedEvents.length).toBe(1);
    expect(receivedEvents[0].type).toBe('slot_update');
    expect(receivedEvents[0].data).toEqual({
      venueId,
      groundId: 'ground_1',
      slotId: 'slot_101',
      state: 'UNAVAILABLE',
    });

    sub.unsubscribe();
  });

  it('enforces maximum 10 active connections per IP and cleans up properly on disconnect', async () => {
    const testIp = '192.168.1.100';
    const subs: Subscription[] = [];

    // Create 10 connections
    for (let i = 0; i < 10; i++) {
      const stream$ = streamService.createStream('venue_ip_test', '2026-11-29', testIp);
      subs.push(stream$.subscribe());
    }

    // 11th connection must throw BadRequestException
    expect(() => {
      streamService.createStream('venue_ip_test', '2026-11-29', testIp);
    }).toThrow(BadRequestException);

    // Unsubscribe 1 connection
    subs[0]!.unsubscribe();

    // Now a new connection must be accepted cleanly
    expect(() => {
      const stream$ = streamService.createStream('venue_ip_test', '2026-11-29', testIp);
      subs.push(stream$.subscribe());
    }).not.toThrow();

    // Clean up all
    subs.forEach(s => s.unsubscribe());
  });
});
