import { WhatsAppTemplate } from '@turfhub/shared';

export const PRE_APPROVED_TURFHUB_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: 'tpl_booking_confirmed_player',
    name: 'th_booking_confirmed_player_v1',
    category: 'UTILITY',
    language: 'en',
    status: 'APPROVED',
    isPreApproved: true,
    description:
      'Instant booking pass sent to the player/host who booked the turf with ground details, QR check-in link, and receipt.',
    sampleVariables: {
      '1': 'Sports Arena Turf',
      '2': 'Pitch 1 (Main Arena)',
      '3': 'Sunday, 30 Nov 2026',
      '4': '07:00 PM - 08:00 PM',
      '5': 'TH-8921',
      '6': '1,200',
    },
    components: [
      {
        type: 'HEADER',
        format: 'TEXT',
        text: '🏟️ Match Booking Confirmed',
      },
      {
        type: 'BODY',
        text: 'Hi! Your booking for {{2}} at {{1}} is confirmed for {{3}} at {{4}}.\n\nBooking ID: #{{5}}\nCourt: {{2}}\nAmount Paid: ₹{{6}}\n\nShow this pass at the turf counter to check in. Have a great match!',
      },
      {
        type: 'FOOTER',
        text: 'TurfHub × LoomiFlow Verified',
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'View Match Pass',
            url: 'https://turf-hub-nine.vercel.app/me/bookings/{{1}}',
          },
          {
            type: 'URL',
            text: 'Turf Directions',
            url: 'https://maps.google.com/?q={{2}}',
          },
        ],
      },
    ],
  },
  {
    id: 'tpl_booking_confirmed_owner',
    name: 'th_booking_confirmed_owner_v1',
    category: 'UTILITY',
    language: 'en',
    status: 'APPROVED',
    isPreApproved: true,
    description:
      'Instant WhatsApp alert sent to the turf manager/front desk when a player books online or walk-in.',
    sampleVariables: {
      '1': 'Pitch 1 (Main Arena)',
      '2': 'Sunday, 30 Nov 2026',
      '3': '07:00 PM - 08:00 PM',
      '4': 'TH-8921',
      '5': 'Rahul Sharma',
      '6': '+91 98765 43210',
      '7': '1,200',
    },
    components: [
      {
        type: 'HEADER',
        format: 'TEXT',
        text: '⚡ New Court Booking Alert',
      },
      {
        type: 'BODY',
        text: 'New booking received for {{1}} on {{2}} at {{3}}!\n\nBooking ID: #{{4}}\nPlayer: {{5}}\nPhone: {{6}}\nPayment: ₹{{7}} (Online Confirmed)\n\nPlease ensure lighting and court are prepared on time.',
      },
      {
        type: 'FOOTER',
        text: 'TurfHub Facility Suite',
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'Open Walk-in Register',
            url: 'https://turf-hub-k6zf.vercel.app/bookings',
          },
        ],
      },
    ],
  },
  {
    id: 'tpl_team_match_pass',
    name: 'th_team_match_pass_v1',
    category: 'UTILITY',
    language: 'en',
    status: 'APPROVED',
    isPreApproved: true,
    description:
      'Sent automatically to all invited teammates and split-pay players with match timings and court location.',
    sampleVariables: {
      '1': 'Rahul Sharma',
      '2': 'Cricket (Box Turf)',
      '3': 'Sports Arena Turf',
      '4': 'Sunday, 30 Nov 2026',
      '5': '07:00 PM - 08:00 PM',
      '6': 'Pitch 1 (Main Arena)',
    },
    components: [
      {
        type: 'HEADER',
        format: 'TEXT',
        text: '🏏 Match Squad Pass',
      },
      {
        type: 'BODY',
        text: 'Hey champion! {{1}} has invited you to play {{2}} at {{3}}.\n\nDate: {{4}}\nTime: {{5}}\nPitch: {{6}}\n\nTap below to confirm your spot and view turf rules & directions.',
      },
      {
        type: 'FOOTER',
        text: 'Squad Lineup • TurfHub',
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'View Match Pass',
            url: 'https://turf-hub-nine.vercel.app/me/bookings/{{1}}',
          },
          {
            type: 'URL',
            text: 'Directions on Maps',
            url: 'https://maps.google.com',
          },
        ],
      },
    ],
  },
  {
    id: 'tpl_booking_reminder_120',
    name: 'th_booking_reminder_120_v1',
    category: 'UTILITY',
    language: 'en',
    status: 'APPROVED',
    isPreApproved: true,
    description:
      'Automated reminder sent X minutes/hours before the match starts with court instructions and weather check.',
    sampleVariables: {
      '1': 'Sports Arena Turf',
      '2': '120',
      '3': '07:00 PM',
      '4': 'Pitch 1 (Main Arena)',
      '5': 'TH-8921',
    },
    components: [
      {
        type: 'HEADER',
        format: 'TEXT',
        text: '⏰ Upcoming Match Reminder',
      },
      {
        type: 'BODY',
        text: 'Warm up! Your game at {{1}} begins in {{2}} minutes ({{3}}).\n\nPitch: {{4}}\nBooking ID: #{{5}}\n\nPlease arrive 10 minutes prior for warmup and footwear checks. Have a winning match!',
      },
      {
        type: 'FOOTER',
        text: 'TurfHub Matchday Alerts',
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'Arena Navigation',
            url: 'https://maps.google.com',
          },
          {
            type: 'QUICK_REPLY',
            text: 'On My Way 🏃',
          },
        ],
      },
    ],
  },
  {
    id: 'tpl_booking_cancelled_player',
    name: 'th_booking_cancelled_player_v1',
    category: 'UTILITY',
    language: 'en',
    status: 'APPROVED',
    isPreApproved: true,
    description:
      'Immediate alert sent when a booking is cancelled with refund details and refund timeline.',
    sampleVariables: {
      '1': 'TH-8921',
      '2': 'Sports Arena Turf',
      '3': 'Sunday, 30 Nov 2026',
      '4': '07:00 PM',
      '5': '1,200',
      '6': 'BANK_REF_912384',
    },
    components: [
      {
        type: 'HEADER',
        format: 'TEXT',
        text: 'Slot Cancellation Notice',
      },
      {
        type: 'BODY',
        text: 'Your slot booking #{{1}} at {{2}} for {{3}} at {{4}} has been cancelled.\n\nRefund of ₹{{5}} has been initiated to your original payment method and will reflect within 2-4 banking days (Ref: {{6}}).',
      },
      {
        type: 'FOOTER',
        text: 'TurfHub Payments',
      },
    ],
  },
  {
    id: 'tpl_review_request',
    name: 'th_review_request_v1',
    category: 'UTILITY',
    language: 'en',
    status: 'APPROVED',
    isPreApproved: true,
    description:
      'Sent 30 minutes after match slot completion asking players for pitch rating & feedback.',
    sampleVariables: {
      '1': 'Sports Arena Turf',
      '2': 'TH-8921',
    },
    components: [
      {
        type: 'HEADER',
        format: 'TEXT',
        text: '🌟 Rate Your Turf Experience',
      },
      {
        type: 'BODY',
        text: 'Thanks for playing at {{1}}! How was the pitch surface, bounce, and stadium lighting?\n\nLeave a quick 30-second review to help fellow players and earn 50 TurfCoins on your next game!',
      },
      {
        type: 'FOOTER',
        text: 'TurfHub Player Community',
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'Rate Pitch & Review',
            url: 'https://turf-hub-nine.vercel.app/me/reviews',
          },
        ],
      },
    ],
  },
];
