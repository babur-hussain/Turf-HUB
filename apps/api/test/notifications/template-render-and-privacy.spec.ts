import { describe, it, expect } from 'vitest';
import {
  TEMPLATES,
  getTemplate,
  renderTemplate,
} from '../../src/modules/notifications/templates/template-registry';
import { NotificationChannel } from '@turfhub/shared';

describe('Notification Templates: Rendering, Validation & Privacy Lint', () => {
  const sampleData: Record<string, any> = {
    booking_confirmed_player: {
      bookingId: '507f1f77bcf86cd799439011',
      bookingCode: 'TH-2026-X89',
      venueName: 'Green Valley Arena',
      groundName: 'Pitch 1',
      date: '2026-11-25',
      time: '18:00',
      totalRupees: '1200',
      sport: 'Football',
    },
    booking_confirmed_owner: {
      bookingId: '507f1f77bcf86cd799439011',
      bookingCode: 'TH-2026-X89',
      venueName: 'Green Valley Arena',
      groundName: 'Pitch 1',
      date: '2026-11-25',
      time: '18:00',
      totalRupees: '1200',
      customerName: 'Rahul Sharma',
      customerPhoneMasked: '+91 98765 ****1',
    },
    booking_reminder_120: {
      bookingId: '507f1f77bcf86cd799439011',
      bookingCode: 'TH-2026-X89',
      venueName: 'Green Valley Arena',
      groundName: 'Pitch 1',
      time: '18:00',
    },
    booking_reminder_30: {
      bookingId: '507f1f77bcf86cd799439011',
      bookingCode: 'TH-2026-X89',
      venueName: 'Green Valley Arena',
      groundName: 'Pitch 1',
      time: '18:00',
    },
    booking_cancelled_by_owner_player: {
      bookingId: '507f1f77bcf86cd799439011',
      bookingCode: 'TH-2026-X89',
      venueName: 'Green Valley Arena',
      groundName: 'Pitch 1',
      refundRupees: '1200',
      reason: 'Turf maintenance',
    },
    booking_cancelled_by_player_player: {
      bookingId: '507f1f77bcf86cd799439011',
      bookingCode: 'TH-2026-X89',
      venueName: 'Green Valley Arena',
      refundRupees: '900',
    },
    booking_cancelled_by_player_owner: {
      bookingId: '507f1f77bcf86cd799439011',
      bookingCode: 'TH-2026-X89',
      venueName: 'Green Valley Arena',
      groundName: 'Pitch 1',
      customerName: 'Rahul Sharma',
      date: '2026-11-25',
      time: '18:00',
    },
    booking_refund_processed: {
      bookingId: '507f1f77bcf86cd799439011',
      bookingCode: 'TH-2026-X89',
      refundRupees: '1200',
      arn: 'ARN1234567890',
    },
    booking_expired: {
      bookingId: '507f1f77bcf86cd799439011',
      bookingCode: 'TH-2026-X89',
      venueName: 'Green Valley Arena',
    },
    booking_late_payment_refunded: {
      bookingId: '507f1f77bcf86cd799439011',
      bookingCode: 'TH-2026-X89',
      refundRupees: '1200',
    },
    booking_completed_review: {
      bookingId: '507f1f77bcf86cd799439011',
      bookingCode: 'TH-2026-X89',
      venueName: 'Green Valley Arena',
    },
    tenant_approved: {
      tenantId: '507f1f77bcf86cd799439012',
      businessName: 'SuperTurf Corp',
    },
    tenant_rejected: {
      tenantId: '507f1f77bcf86cd799439012',
      businessName: 'SuperTurf Corp',
      reason: 'Incomplete KYC documents',
    },
    tenant_suspended: {
      tenantId: '507f1f77bcf86cd799439012',
      businessName: 'SuperTurf Corp',
      reason: 'Repeated cancellation disputes',
    },
    venue_approved: {
      venueId: '507f1f77bcf86cd799439013',
      venueName: 'Green Valley Arena',
    },
    venue_rejected: {
      venueId: '507f1f77bcf86cd799439013',
      venueName: 'Green Valley Arena',
      reason: 'Safety compliance pending',
    },
    payout_released: {
      tenantId: '507f1f77bcf86cd799439014',
      amountRupees: '1170.00',
      bookingCode: 'TH-2026-X89',
    },
    payout_failed: {
      tenantId: '507f1f77bcf86cd799439014',
      amountRupees: '1170.00',
      bookingCode: 'TH-2026-X89',
      reason: 'Bank account number invalid',
    },
    owner_daily_digest: {
      tenantId: '507f1f77bcf86cd799439014',
      date: '2026-11-25',
      bookingsCount: 5,
      firstBookingTime: '06:00 AM',
    },
    admin_alert: {
      alertKey: 'gateway_spike',
      title: 'Payment Gateway Alert',
      details: 'High webhook latency detected',
      count: 2,
    },
    booking_team_match_pass: {
      bookingId: '507f1f77bcf86cd799439011',
      bookingCode: 'TH-2026-X89',
      hostName: 'Rahul Sharma',
      sport: 'Football',
      venueName: 'Green Valley Turf',
      groundName: 'Pitch 1',
      date: '2026-11-25',
      time: '06:00 PM',
    },
    match_participant_added: {
      matchId: '507f1f77bcf86cd799439021',
      sport: 'Cricket',
      venueName: 'Green Valley Turf',
    },
    match_completed_result: {
      matchId: '507f1f77bcf86cd799439021',
      sport: 'Cricket',
      venueName: 'Green Valley Turf',
      summary: 'Royal Strikers won by 12 runs',
    },
    match_result_corrected: {
      matchId: '507f1f77bcf86cd799439021',
      revision: 2,
      reason: 'Umpire verified boundary count',
    },
    match_milestone_push: {
      matchId: '507f1f77bcf86cd799439021',
      sport: 'Cricket',
      headlineEn: '50* Milestone Reached!',
      headlineHi: 'अर्धशतक पूरा!',
      scoreText: 'IND 142/2 (15.4 ov)',
    },
    slot_waitlist_available: {
      venueId: '507f1f77bcf86cd799439031',
      venueName: 'Green Valley Turf',
      groundName: 'Pitch 1',
      slotId: '507f1f77bcf86cd799439032',
      date: '2026-12-20',
      time: '7:00 PM',
    },
    admin_custom_broadcast: {
      broadcastId: '507f1f77bcf86cd799439041',
      title: 'Weekend Cricket Bonanza!',
      body: 'Book your evening pitch today and get instant entry pass confirmation.',
      deepLink: 'turfhub://search',
      androidChannelId: 'promotions',
    },
  };

  const ALL_CHANNELS = [
    NotificationChannel.INBOX,
    NotificationChannel.PUSH,
    NotificationChannel.WHATSAPP,
    NotificationChannel.SMS,
    NotificationChannel.EMAIL,
  ];

  it('should have exactly 27 registered templates in TEMPLATES catalog', () => {
    expect(Object.keys(TEMPLATES)).toHaveLength(27);
    expect(Object.keys(sampleData)).toHaveLength(27);
  });

  it('should render all templates in English (en) without throwing', () => {
    for (const key of Object.keys(TEMPLATES)) {
      const data = sampleData[key];
      expect(data).toBeDefined();

      for (const channel of ALL_CHANNELS) {
        const rendered = renderTemplate(key, channel, 'en', data);
        expect(rendered).toBeDefined();

        if (channel === NotificationChannel.INBOX && rendered.inbox) {
          expect(rendered.inbox.title).toBeTruthy();
          expect(rendered.inbox.body).toBeTruthy();
        } else if (channel === NotificationChannel.PUSH && rendered.push) {
          expect(rendered.push.title).toBeTruthy();
          expect(rendered.push.body).toBeTruthy();
        } else if (channel === NotificationChannel.WHATSAPP && rendered.whatsapp) {
          expect(rendered.whatsapp.templateName).toBeTruthy();
          expect(['en', 'en_US']).toContain(rendered.whatsapp.languageCode);
          expect(rendered.whatsapp.textFallback).toBeTruthy();
        } else if (channel === NotificationChannel.SMS && rendered.sms) {
          expect(rendered.sms.dltTemplateId).toBeTruthy();
          expect(rendered.sms.text).toBeTruthy();
        } else if (channel === NotificationChannel.EMAIL && rendered.email) {
          expect(rendered.email.subject).toBeTruthy();
          expect(rendered.email.html).toContain('TurfHub');
          expect(rendered.email.text).toBeTruthy();
        }
      }
    }
  });

  it('should render all templates in Hindi (hi) with Devanagari text for localized channels', () => {
    for (const key of Object.keys(TEMPLATES)) {
      const data = sampleData[key];
      for (const channel of ALL_CHANNELS) {
        const rendered = renderTemplate(key, channel, 'hi', data);
        expect(rendered).toBeDefined();

        if (rendered.whatsapp && (key.startsWith('booking_') || key === 'tenant_approved')) {
          expect(rendered.whatsapp.languageCode).toBe('hi');
        }

        const renderedStr = JSON.stringify(rendered);
        // If template has Hindi translation, check Devanagari unicode block \u0900-\u097F
        if (key.startsWith('booking_') || key.startsWith('match_') || key === 'tenant_approved') {
          const hasDevanagari = /[\u0900-\u097F]/.test(renderedStr);
          expect(hasDevanagari).toBe(true);
        }
      }
    }
  });

  it('should enforce strict Zod validation and reject invalid or missing variables', () => {
    // Missing required totalRupees
    expect(() => {
      renderTemplate('booking_confirmed_player', NotificationChannel.INBOX, 'en', {
        bookingId: '123',
        bookingCode: 'TH-123',
        venueName: 'Arena',
        groundName: 'G1',
        date: '2026-11-25',
        time: '18:00',
        // missing totalRupees and sport
      } as any);
    }).toThrow();
  });

  describe('Privacy Lint: Player Templates Must NEVER Leak Financial Internals', () => {
    const playerTemplates = [
      'booking_confirmed_player',
      'booking_reminder_120',
      'booking_reminder_30',
      'booking_cancelled_by_owner_player',
      'booking_cancelled_by_player_player',
      'booking_expired',
      'booking_completed_review',
      'booking_refund_processed',
      'booking_team_match_pass',
    ];

    const forbiddenPatterns = [
      /platform[\s_-]?fee/i,
      /owner[\s_-]?amount/i,
      /gateway[\s_-]?fee/i,
      /commission/i,
      /bps/i,
      /payout/i,
      /\b\d{10}\b/, // Raw unmasked 10-digit phone numbers
    ];

    it.each(playerTemplates)(
      'template "%s" must not leak financial internals or unmasked phone numbers in EN and HI',
      templateKey => {
        expect(getTemplate(templateKey)).toBeDefined();
        const data = sampleData[templateKey];

        for (const lang of ['en', 'hi'] as const) {
          for (const channel of ALL_CHANNELS) {
            const rendered = renderTemplate(templateKey, channel, lang, data);
            const renderedText = JSON.stringify(rendered);

            for (const pattern of forbiddenPatterns) {
              const match = pattern.test(renderedText);
              expect(match).toBe(false);
            }
          }
        }
      },
    );
  });
});
