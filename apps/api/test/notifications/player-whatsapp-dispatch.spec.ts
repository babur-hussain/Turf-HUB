import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Types } from 'mongoose';
import {
  BookingSource,
  DeliveryStatus,
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
  WhatsAppTemplateStatus,
} from '@turfhub/shared';
import { BookingNotificationListener } from '../../src/modules/notifications/listeners/booking.listener';
import { NotificationService } from '../../src/modules/notifications/services/notification.service';
import { NotificationRoutingService } from '../../src/modules/notifications/services/notification-routing.service';
import { NotificationConsumerService } from '../../src/modules/notifications/queues/notification-consumer.service';

describe('Player & Squad WhatsApp Template Dispatch', () => {
  let notificationServiceMock: any;
  let bookingModel: any;
  let listener: BookingNotificationListener;

  beforeEach(() => {
    notificationServiceMock = {
      dispatch: vi.fn().mockResolvedValue({ deliveryIds: ['del_1'] }),
    };
    bookingModel = {
      findById: vi.fn(),
    };
    listener = new BookingNotificationListener(notificationServiceMock, bookingModel);
  });

  it('dispatches booking_confirmed_player AND normalized booking_team_match_pass to unique players (skipping host duplicate)', async () => {
    const bookingId = new Types.ObjectId().toString();
    const tenantId = new Types.ObjectId().toString();
    const userId = new Types.ObjectId().toString();
    const venueId = new Types.ObjectId().toString();

    bookingModel.findById.mockResolvedValue({
      _id: bookingId,
      bookingCode: 'TH-TEAM-01',
      venueId,
      venueName: 'Sports Arena Turf',
      groundName: 'Pitch 1',
      sport: 'Cricket',
      source: BookingSource.ONLINE,
      startTime: new Date('2026-12-02T12:30:00.000Z'),
      customer: {
        name: 'Babur Hussain',
        phone: '+916264134364',
      },
      players: [
        { name: 'Babur Hussain', phone: '6264134364', role: 'Captain' }, // duplicate of host -> skip
        { name: 'Vikas', phone: '8251009915', role: 'Player' }, // 10-digit -> normalize to +91
        { name: 'Vikas Dup', phone: '+918251009915', role: 'Player' }, // duplicate -> skip
        { name: 'Rohit', phone: '9876543210', role: 'Player' },
        { name: 'No Phone Player', role: 'Player' }, // missing phone -> skip safely
      ],
      pricing: { totalPaise: 150000 },
    });

    await listener.handleBookingConfirmed({
      bookingId,
      bookingCode: 'TH-TEAM-01',
      tenantId,
      userId,
      groundId: new Types.ObjectId().toString(),
      totalPaise: 150000,
    });

    // Host + Owner + 2 unique squad players (8251009915 & 9876543210)
    expect(notificationServiceMock.dispatch).toHaveBeenCalledTimes(4);

    expect(notificationServiceMock.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'booking.confirmed.player',
        recipientUserId: userId,
        recipientPhone: '+916264134364',
        templateKey: 'booking_confirmed_player',
      }),
    );

    expect(notificationServiceMock.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'booking.confirmed.owner',
        recipientTenant: { tenantId },
        templateKey: 'booking_confirmed_owner',
      }),
    );

    expect(notificationServiceMock.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'booking.confirmed.teamPlayer',
        recipientPhone: '+918251009915',
        templateKey: 'booking_team_match_pass',
        channelsOverride: [NotificationChannel.WHATSAPP],
        priority: NotificationPriority.CRITICAL,
        dedupeKey: `notif_bk_team_pass_${bookingId}_918251009915`,
        data: expect.objectContaining({
          bookingId,
          venueId,
          bookingCode: 'TH-TEAM-01',
          hostName: 'Babur Hussain',
          sport: 'Cricket',
          venueName: 'Sports Arena Turf',
          groundName: 'Pitch 1',
        }),
      }),
    );

    expect(notificationServiceMock.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'booking.confirmed.teamPlayer',
        recipientPhone: '+919876543210',
        templateKey: 'booking_team_match_pass',
        dedupeKey: `notif_bk_team_pass_${bookingId}_919876543210`,
      }),
    );
  });

  it('dispatches booking_team_match_pass when roster is updated via booking.playersUpdated', async () => {
    const bookingId = new Types.ObjectId().toString();
    bookingModel.findById.mockResolvedValue({
      _id: bookingId,
      bookingCode: 'TH-ROSTER-02',
      venueId: new Types.ObjectId().toString(),
      venueName: 'Sports Arena Turf',
      groundName: 'Main Pitch',
      sport: 'Football',
      startTime: new Date('2026-12-03T14:00:00.000Z'),
      customer: { name: 'Aman', phone: '+916264134364' },
      players: [{ name: 'Karan', phone: '9123456789', role: 'Striker' }],
    });

    await listener.handleBookingPlayersUpdated({ bookingId });

    expect(notificationServiceMock.dispatch).toHaveBeenCalledTimes(1);
    expect(notificationServiceMock.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'booking.confirmed.teamPlayer',
        recipientPhone: '+919123456789',
        templateKey: 'booking_team_match_pass',
      }),
    );
  });

  it('routes WALK_IN player confirmation directly by customer phone rather than owner userId', async () => {
    const bookingId = new Types.ObjectId().toString();
    const tenantId = new Types.ObjectId().toString();
    const ownerUserId = new Types.ObjectId().toString();

    bookingModel.findById.mockResolvedValue({
      _id: bookingId,
      bookingCode: 'TH-WALKIN-1',
      venueId: new Types.ObjectId().toString(),
      venueName: 'Sports Arena Turf',
      groundName: 'Pitch 2',
      source: BookingSource.WALK_IN,
      startTime: new Date('2026-12-02T14:00:00.000Z'),
      customer: {
        name: 'Walk-in Player',
        phone: '+919988776655',
      },
      players: [],
      pricing: { totalPaise: 100000 },
    });

    await listener.handleBookingConfirmed({
      bookingId,
      bookingCode: 'TH-WALKIN-1',
      tenantId,
      userId: ownerUserId,
      groundId: new Types.ObjectId().toString(),
      totalPaise: 100000,
    });

    expect(notificationServiceMock.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: 'booking.confirmed.player',
        recipientUserId: undefined,
        recipientPhone: '+919988776655',
        templateKey: 'booking_confirmed_player',
      }),
    );
  });

  it('NotificationService falls back to direct WhatsApp phone dispatch when recipientUserId is missing in DB', async () => {
    const createdDocs: any[] = [];
    const deliveryModel: any = vi.fn(function (this: any, doc: any) {
      const saved = {
        ...doc,
        _id: new Types.ObjectId(),
        save: vi.fn().mockResolvedValue(true),
      };
      createdDocs.push(saved);
      return saved;
    });
    deliveryModel.findOne = vi.fn().mockResolvedValue(null);

    const preferenceModel: any = { findOne: vi.fn() };
    const ownerSettingsModel: any = { findOne: vi.fn() };
    const userModel: any = {
      findById: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(null) }),
    };
    const routingService = new NotificationRoutingService();
    const queueService: any = {
      isQueueLive: vi.fn().mockReturnValue(true),
      enqueue: vi.fn().mockResolvedValue(true),
      scheduleFallbackCheck: vi.fn().mockResolvedValue(true),
    };
    const consumerService: any = { processJob: vi.fn() };
    const alertService: any = {};

    const service = new NotificationService(
      deliveryModel,
      preferenceModel,
      ownerSettingsModel,
      userModel,
      routingService,
      queueService,
      consumerService,
      alertService,
    );

    const res = await service.dispatch({
      eventKey: 'booking.confirmed.player',
      recipientUserId: new Types.ObjectId().toString(),
      recipientPhone: '+918251009915',
      templateKey: 'booking_confirmed_player',
      dedupeKey: 'dedupe_fallback_phone_test',
      priority: NotificationPriority.CRITICAL,
      data: { bookingId: 'b1', bookingCode: 'TH-1' },
    });

    expect(res.deliveryIds).toHaveLength(1);
    expect(createdDocs[0]).toEqual(
      expect.objectContaining({
        channel: NotificationChannel.WHATSAPP,
        recipient: '+918251009915',
        templateKey: 'booking_confirmed_player',
      }),
    );
  });

  it('NotificationConsumerService uses admin playerTemplateName (th_team_match_pass_v2) for booking_team_match_pass and honors notifyPlayersOnBooking', async () => {
    const venueId = new Types.ObjectId().toString();
    const deliveryDoc = {
      _id: 'del_team_1',
      channel: NotificationChannel.WHATSAPP,
      recipient: '+918251009915',
      templateKey: 'booking_team_match_pass',
      status: DeliveryStatus.QUEUED,
      save: vi.fn().mockResolvedValue(true),
    };
    const deliveryModel: any = {
      findById: vi.fn().mockResolvedValue(deliveryDoc),
    };
    const waTemplateModel: any = {
      findOne: vi.fn().mockResolvedValue({
        name: 'th_team_match_pass_v2',
        status: WhatsAppTemplateStatus.APPROVED,
        language: 'en',
      }),
    };
    const venueModel: any = {
      findById: vi.fn().mockResolvedValue({
        _id: venueId,
        whatsappSettings: {
          enabled: true,
          apiKey: 'venue_key',
          apiSecret: 'venue_sec',
          automation: {
            notifyPlayersOnBooking: true,
            playerTemplateName: 'th_team_match_pass_v2',
          },
          customTemplates: [
            {
              name: 'th_team_match_pass_v2',
              status: 'APPROVED',
              language: 'en',
              components: [{ type: 'BODY', text: 'Invite {{1}} {{2}} {{3}} {{4}} {{5}} {{6}}' }],
            },
          ],
        },
      }),
    };
    const waProvider: any = {
      sendWhatsApp: vi.fn().mockResolvedValue({ success: true, messageId: 'wamid_team_1' }),
    };

    const consumer = new NotificationConsumerService(
      deliveryModel,
      {} as any,
      {} as any,
      waTemplateModel,
      { isAvailable: () => false } as any,
      {} as any,
      {} as any,
      waProvider,
      waProvider,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { get: vi.fn() } as any,
      waProvider,
      venueModel,
    );
    consumer.setProviders({ whatsapp: waProvider });

    await consumer.processJob({
      deliveryId: 'del_team_1',
      channel: NotificationChannel.WHATSAPP,
      category: NotificationCategory.BOOKINGS,
      priority: NotificationPriority.CRITICAL,
      recipient: '+918251009915',
      templateKey: 'booking_team_match_pass',
      language: 'en',
      data: {
        bookingId: 'bk_123',
        venueId,
        bookingCode: 'TH-TEAM',
        hostName: 'Babur',
        sport: 'Cricket',
        venueName: 'Sports Arena Turf',
        groundName: 'Pitch 1',
        date: '02/12/2026',
        time: '07:00 PM',
      },
      dedupeKey: 'notif_bk_team_pass_bk_123_918251009915',
    });

    expect(waProvider.sendWhatsApp).toHaveBeenCalledWith(
      '+918251009915',
      expect.objectContaining({ templateName: 'th_team_match_pass_v2' }),
      'notif_bk_team_pass_bk_123_918251009915',
      expect.objectContaining({ apiKey: 'venue_key', apiSecret: 'venue_sec' }),
    );
    expect(deliveryDoc.status).toBe(DeliveryStatus.SENT);
  });
});
