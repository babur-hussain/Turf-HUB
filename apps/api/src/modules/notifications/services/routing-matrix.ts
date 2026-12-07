import { NotificationCategory, NotificationChannel, NotificationPriority } from '@turfhub/shared';

export interface RouteRule {
  category: NotificationCategory;
  priority: NotificationPriority;
  defaultChannels: NotificationChannel[];
  fallbackAllowed?: boolean;
}

export const DEFAULT_CHANNEL_MATRIX: Record<string, RouteRule> = {
  // Player Events
  'booking.confirmed.player': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.CRITICAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
      NotificationChannel.WHATSAPP,
      NotificationChannel.EMAIL,
    ],
    fallbackAllowed: true,
  },
  'booking.confirmed.teamPlayer': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.CRITICAL,
    defaultChannels: [NotificationChannel.WHATSAPP],
    fallbackAllowed: false,
  },
  'booking.reminder.120': {
    category: NotificationCategory.REMINDERS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
      NotificationChannel.WHATSAPP,
    ],
    fallbackAllowed: false,
  },
  'booking.reminder.30': {
    category: NotificationCategory.REMINDERS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
      NotificationChannel.WHATSAPP,
    ],
    fallbackAllowed: false,
  },
  'booking.cancelled.by_owner.player': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.CRITICAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
      NotificationChannel.WHATSAPP,
    ],
    fallbackAllowed: true,
  },
  'booking.cancelled.by_player.player': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
      NotificationChannel.WHATSAPP,
    ],
    fallbackAllowed: false,
  },
  'booking.refundProcessed': {
    category: NotificationCategory.REFUNDS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
      NotificationChannel.WHATSAPP,
    ],
    fallbackAllowed: true,
  },
  'booking.expired': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.LOW,
    defaultChannels: [NotificationChannel.INBOX, NotificationChannel.PUSH],
    fallbackAllowed: false,
  },
  'booking.latePaymentRefunded': {
    category: NotificationCategory.REFUNDS,
    priority: NotificationPriority.CRITICAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
      NotificationChannel.WHATSAPP,
      NotificationChannel.EMAIL,
    ],
    fallbackAllowed: true,
  },
  'booking.completed.review': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.LOW,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
      NotificationChannel.WHATSAPP,
    ],
    fallbackAllowed: false,
  },

  // Owner Events
  'booking.confirmed.owner': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.CRITICAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.WHATSAPP,
      NotificationChannel.PUSH,
    ],
    fallbackAllowed: true,
  },
  'booking.cancelled.by_player.owner': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.WHATSAPP,
      NotificationChannel.PUSH,
    ],
    fallbackAllowed: true,
  },
  'tenant.approved': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.WHATSAPP,
      NotificationChannel.PUSH,
      NotificationChannel.EMAIL,
    ],
  },
  'tenant.rejected': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.CRITICAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.WHATSAPP,
      NotificationChannel.PUSH,
      NotificationChannel.EMAIL,
    ],
  },
  'tenant.suspended': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.CRITICAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.WHATSAPP,
      NotificationChannel.PUSH,
      NotificationChannel.EMAIL,
    ],
  },
  'tenant.kycSubmitted': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
      NotificationChannel.EMAIL,
    ],
  },
  'tenant.razorpayStatusChanged': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.WHATSAPP,
      NotificationChannel.PUSH,
      NotificationChannel.EMAIL,
    ],
  },
  'venue.approved': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.WHATSAPP,
      NotificationChannel.PUSH,
      NotificationChannel.EMAIL,
    ],
  },
  'venue.rejected': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.CRITICAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.WHATSAPP,
      NotificationChannel.PUSH,
      NotificationChannel.EMAIL,
    ],
  },
  'venue.paused': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.WHATSAPP,
      NotificationChannel.PUSH,
      NotificationChannel.EMAIL,
    ],
  },
  'payout.released': {
    category: NotificationCategory.PAYOUTS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
      NotificationChannel.EMAIL,
    ],
  },
  'payout.failed': {
    category: NotificationCategory.PAYOUTS,
    priority: NotificationPriority.CRITICAL,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
      NotificationChannel.EMAIL,
    ],
  },
  'owner.dailyDigest': {
    category: NotificationCategory.DIGESTS,
    priority: NotificationPriority.LOW,
    defaultChannels: [
      NotificationChannel.INBOX,
      NotificationChannel.PUSH,
      NotificationChannel.EMAIL,
    ],
  },
  // Live Scoring Events (push + inbox only in S1; no unsolicited SMS/WhatsApp)
  'scoring.participant.added': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [NotificationChannel.INBOX, NotificationChannel.PUSH],
    fallbackAllowed: false,
  },
  'scoring.match.completed': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [NotificationChannel.INBOX, NotificationChannel.PUSH],
    fallbackAllowed: false,
  },
  'scoring.match.resultRevised': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.CRITICAL,
    defaultChannels: [NotificationChannel.INBOX, NotificationChannel.PUSH],
    fallbackAllowed: false,
  },
  // Live Match Follow Milestone Push ONLY (strictly throttled push, never SMS/WhatsApp/Email)
  'scoring.match.milestone': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [NotificationChannel.PUSH],
    fallbackAllowed: false,
  },
  // Waitlist Slot Released Alert
  'waitlist.slot_released': {
    category: NotificationCategory.BOOKINGS,
    priority: NotificationPriority.CRITICAL,
    defaultChannels: [NotificationChannel.INBOX, NotificationChannel.PUSH],
    fallbackAllowed: false,
  },
  // Super Admin Custom Broadcast Notification
  'admin.custom.broadcast': {
    category: NotificationCategory.PROMOTIONS,
    priority: NotificationPriority.NORMAL,
    defaultChannels: [NotificationChannel.PUSH, NotificationChannel.INBOX],
    fallbackAllowed: false,
  },
};
