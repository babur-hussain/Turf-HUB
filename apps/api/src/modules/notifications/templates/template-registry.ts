import { NotificationCategory, NotificationChannel } from '@turfhub/shared';
import { z } from 'zod';
import { TemplateDefinition, RenderedContent } from './template.types';
import { renderBaseEmailHtml } from './email-layout';

// Helper for formatting Meta WhatsApp components
function makeWhatsAppComponents(bodyParams: string[], buttonUrlParam?: string): any[] {
  const components: any[] = [
    {
      type: 'body',
      parameters: bodyParams.map(text => ({ type: 'text', text: String(text ?? '') })),
    },
  ];
  if (buttonUrlParam) {
    components.push({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{ type: 'text', text: String(buttonUrlParam) }],
    });
  }
  return components;
}

export const TEMPLATES: Record<string, TemplateDefinition> = {
  // 1. booking_confirmed_player
  booking_confirmed_player: {
    key: 'booking_confirmed_player',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_booking_confirmed_player_v1',
    dltTemplateId: '1407161234567890101',
    schema: z.object({
      bookingId: z.string(),
      bookingCode: z.string(),
      venueName: z.string(),
      groundName: z.string(),
      date: z.string(),
      time: z.string(),
      totalRupees: z.string(),
      sport: z.string().optional().default('Turf'),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const pushTitle = isHi
        ? `बुकिंग कन्फर्म! - ${data.bookingCode}`
        : `Booking Confirmed! - ${data.bookingCode}`;
      const pushBody = isHi
        ? `${data.venueName} (${data.groundName}) पर आपका स्लॉट ${data.date} को ${data.time} बजे कन्फर्म हो गया है।`
        : `Your slot at ${data.venueName} (${data.groundName}) is confirmed for ${data.date} at ${data.time}.`;

      return {
        push: {
          title: pushTitle,
          body: pushBody,
          deepLink: `turfhub://bookings/${data.bookingId}`,
          androidChannelId: 'bookings_channel',
          collapseKey: `booking_${data.bookingId}`,
          data: { bookingId: data.bookingId, bookingCode: data.bookingCode },
        },
        inbox: {
          title: pushTitle,
          body: pushBody,
          data: { bookingId: data.bookingId, bookingCode: data.bookingCode },
        },
        whatsapp: {
          templateName: 'th_booking_confirmed_player_v1',
          languageCode: isHi ? 'hi' : 'en',
          components: makeWhatsAppComponents(
            [
              data.venueName,
              data.groundName,
              data.date,
              data.time,
              data.bookingCode,
              data.totalRupees,
            ],
            data.bookingId,
          ),
          textFallback: isHi
            ? `नमस्ते! आपकी TurfHub बुकिंग #${data.bookingCode} कन्फर्म हो गई है। स्थल: ${data.venueName} (${data.groundName}), दिनांक: ${data.date}, समय: ${data.time}। राशि: ₹${data.totalRupees}। पास लिंक: https://turf-hub-nine.vercel.app/me/bookings/${data.bookingId}`
            : `Hi! Your TurfHub booking #${data.bookingCode} is confirmed. Venue: ${data.venueName} (${data.groundName}), Date: ${data.date}, Time: ${data.time}. Amount: ₹${data.totalRupees}. Match Pass: https://turf-hub-nine.vercel.app/me/bookings/${data.bookingId}`,
        },
        sms: {
          dltTemplateId: '1407161234567890101',
          text: isHi
            ? `TurfHub: आपकी बुकिंग #${data.bookingCode} ${data.venueName} पर ${data.date} को ${data.time} बजे कन्फर्म है।`
            : `TurfHub: Booking #${data.bookingCode} confirmed at ${data.venueName} for ${data.date} at ${data.time}.`,
        },
        email: {
          subject: isHi
            ? `बुकिंग कन्फर्मेशन: #${data.bookingCode} - TurfHub`
            : `Booking Confirmation: #${data.bookingCode} - TurfHub`,
          html: renderBaseEmailHtml({
            title: isHi ? 'आपकी बुकिंग कन्फर्म हो गई है!' : 'Your Booking is Confirmed!',
            bodyContentHtml: `
              <p>${isHi ? 'नमस्ते,' : 'Hi there,'}</p>
              <p>${
                isHi
                  ? `आपकी बुकिंग <strong>#${data.bookingCode}</strong> सफलतापूर्वक कन्फर्म हो गई है।`
                  : `Your booking <strong>#${data.bookingCode}</strong> has been successfully confirmed.`
              }</p>
              <table style="width: 100%; border-collapse: collapse; margin: 20px 0; background: #f9fafb; border-radius: 6px; padding: 12px;">
                <tr><td style="padding: 8px;"><strong>${isHi ? 'स्थान' : 'Venue'}:</strong></td><td>${data.venueName}</td></tr>
                <tr><td style="padding: 8px;"><strong>${isHi ? 'मैदान' : 'Ground'}:</strong></td><td>${data.groundName}</td></tr>
                <tr><td style="padding: 8px;"><strong>${isHi ? 'दिनांक' : 'Date'}:</strong></td><td>${data.date}</td></tr>
                <tr><td style="padding: 8px;"><strong>${isHi ? 'समय' : 'Time'}:</strong></td><td>${data.time}</td></tr>
                <tr><td style="padding: 8px;"><strong>${isHi ? 'कुल भुगतान' : 'Total Paid'}:</strong></td><td>₹${data.totalRupees}</td></tr>
              </table>
            `,
            actionButton: {
              text: isHi ? 'बुकिंग देखें' : 'View Booking',
              url: `https://turf-hub-nine.vercel.app/me/bookings/${data.bookingId}`,
            },
          }),
          text: isHi
            ? `आपकी बुकिंग #${data.bookingCode} ${data.venueName} पर ${data.date} को ${data.time} बजे कन्फर्म है। कुल: ₹${data.totalRupees}`
            : `Your booking #${data.bookingCode} at ${data.venueName} for ${data.date} at ${data.time} is confirmed. Total: ₹${data.totalRupees}`,
        },
      };
    },
  },

  // 2. booking_confirmed_owner
  booking_confirmed_owner: {
    key: 'booking_confirmed_owner',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_booking_confirmed_owner_v1',
    dltTemplateId: '1407161234567890102',
    schema: z.object({
      bookingId: z.string(),
      bookingCode: z.string(),
      venueName: z.string(),
      groundName: z.string(),
      date: z.string(),
      time: z.string(),
      customerName: z.string(),
      customerPhoneMasked: z.string(),
      totalRupees: z.string().optional().default('0'),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const pushTitle = isHi
        ? `नई बुकिंग! - ${data.bookingCode}`
        : `New Booking! - ${data.bookingCode}`;
      const pushBody = isHi
        ? `${data.customerName} ने ${data.groundName} के लिए ${data.date} को ${data.time} बजे बुक किया।`
        : `${data.customerName} booked ${data.groundName} on ${data.date} at ${data.time}.`;

      return {
        push: {
          title: pushTitle,
          body: pushBody,
          deepLink: `turfhub://owner/bookings/${data.bookingId}`,
          androidChannelId: 'owner_bookings_channel',
          collapseKey: `owner_booking_${data.bookingId}`,
          data: { bookingId: data.bookingId, bookingCode: data.bookingCode },
        },
        inbox: {
          title: pushTitle,
          body: pushBody,
          data: { bookingId: data.bookingId, bookingCode: data.bookingCode },
        },
        whatsapp: {
          templateName: 'th_booking_confirmed_owner_v1',
          languageCode: isHi ? 'hi' : 'en',
          components: makeWhatsAppComponents([
            data.groundName,
            data.date,
            data.time,
            data.bookingCode,
            data.customerName,
            data.customerPhoneMasked,
            data.totalRupees || '0',
          ]),
          textFallback: isHi
            ? `नई ऑनलाइन बुकिंग #${data.bookingCode}! मैदान: ${data.groundName}, दिनांक: ${data.date}, समय: ${data.time}, ग्राहक: ${data.customerName} (${data.customerPhoneMasked}), भुगतान: ₹${data.totalRupees || '0'}।`
            : `New online booking #${data.bookingCode}! Ground: ${data.groundName}, Date: ${data.date}, Time: ${data.time}, Customer: ${data.customerName} (${data.customerPhoneMasked}), Payment: ₹${data.totalRupees || '0'}.`,
        },
        sms: {
          dltTemplateId: '1407161234567890102',
          text: isHi
            ? `TurfHub: नई बुकिंग #${data.bookingCode} ${data.groundName} के लिए ${data.date} को ${data.time} बजे। ग्राहक: ${data.customerName}`
            : `TurfHub: New booking #${data.bookingCode} at ${data.groundName} for ${data.date} at ${data.time}. Customer: ${data.customerName}`,
        },
        email: {
          subject: isHi
            ? `नई बुकिंग प्राप्त हुई: #${data.bookingCode}`
            : `New Booking Received: #${data.bookingCode}`,
          html: renderBaseEmailHtml({
            title: isHi ? 'नई ऑनलाइन बुकिंग प्राप्त हुई' : 'New Online Booking Received',
            bodyContentHtml: `
              <p>${isHi ? 'नमस्ते पार्टनर,' : 'Hello Partner,'}</p>
              <p>${
                isHi
                  ? `आपके मैदान के लिए एक नई बुकिंग <strong>#${data.bookingCode}</strong> प्राप्त हुई है।`
                  : `You have received a new booking <strong>#${data.bookingCode}</strong> for your court.`
              }</p>
              <table style="width: 100%; border-collapse: collapse; margin: 20px 0; background: #f9fafb; border-radius: 6px; padding: 12px;">
                <tr><td style="padding: 8px;"><strong>${isHi ? 'मैदान' : 'Ground'}:</strong></td><td>${data.groundName}</td></tr>
                <tr><td style="padding: 8px;"><strong>${isHi ? 'दिनांक' : 'Date'}:</strong></td><td>${data.date}</td></tr>
                <tr><td style="padding: 8px;"><strong>${isHi ? 'समय' : 'Time'}:</strong></td><td>${data.time}</td></tr>
                <tr><td style="padding: 8px;"><strong>${isHi ? 'ग्राहक' : 'Customer'}:</strong></td><td>${data.customerName}</td></tr>
                <tr><td style="padding: 8px;"><strong>${isHi ? 'फोन' : 'Phone'}:</strong></td><td>${data.customerPhoneMasked}</td></tr>
              </table>
            `,
            actionButton: {
              text: isHi ? 'डैशबोर्ड में देखें' : 'View in Dashboard',
              url: `https://turf-hub-k6zf.vercel.app/bookings`,
            },
          }),
          text: isHi
            ? `नई बुकिंग #${data.bookingCode} ${data.groundName} के लिए ${data.date} को ${data.time} बजे। ग्राहक: ${data.customerName} (${data.customerPhoneMasked})`
            : `New booking #${data.bookingCode} for ${data.groundName} on ${data.date} at ${data.time}. Customer: ${data.customerName} (${data.customerPhoneMasked})`,
        },
      };
    },
  },

  // 3. booking_reminder_120
  booking_reminder_120: {
    key: 'booking_reminder_120',
    category: NotificationCategory.REMINDERS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_booking_reminder_120_v1',
    dltTemplateId: '1407161234567890103',
    schema: z.object({
      bookingId: z.string(),
      bookingCode: z.string(),
      venueName: z.string(),
      groundName: z.string(),
      time: z.string(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi ? '2 घंटे में आपका खेल!' : 'Upcoming Game in 2 Hours!';
      const body = isHi
        ? `${data.venueName} (${data.groundName}) पर आपकी बुकिंग ${data.time} बजे शुरू होगी। समय पर पहुंचें!`
        : `Your booking at ${data.venueName} (${data.groundName}) starts at ${data.time}. See you there!`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://bookings/${data.bookingId}`,
          androidChannelId: 'reminders_channel',
          collapseKey: `reminder_${data.bookingId}`,
          data: { bookingId: data.bookingId },
        },
        inbox: { title, body, data: { bookingId: data.bookingId } },
        whatsapp: {
          templateName: 'th_booking_reminder_120_v1',
          languageCode: isHi ? 'hi' : 'en',
          components: makeWhatsAppComponents([
            data.venueName,
            '120',
            data.time,
            data.groundName,
            data.bookingCode,
          ]),
          textFallback: isHi
            ? `रिमाइंडर: ${data.venueName} पर आपकी बुकिंग #${data.bookingCode} 2 घंटे में (${data.time}) शुरू होगी।`
            : `Reminder: Booking #${data.bookingCode} at ${data.venueName} starts in 2 hours at ${data.time}.`,
        },
        sms: {
          dltTemplateId: '1407161234567890103',
          text: `TurfHub: Game reminder for #${data.bookingCode} at ${data.venueName} at ${data.time}.`,
        },
      };
    },
  },

  // 4. booking_reminder_30
  booking_reminder_30: {
    key: 'booking_reminder_30',
    category: NotificationCategory.REMINDERS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_booking_reminder_30_v1',
    dltTemplateId: '1407161234567890104',
    schema: z.object({
      bookingId: z.string(),
      bookingCode: z.string(),
      venueName: z.string(),
      groundName: z.string(),
      time: z.string(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi ? '30 मिनट में खेल शुरू होगा!' : 'Game Starts in 30 Minutes!';
      const body = isHi
        ? `${data.venueName} पर आपका स्लॉट ${data.time} बजे शुरू होने वाला है। वार्म-अप के लिए तैयार हो जाएं!`
        : `Your slot at ${data.venueName} starts at ${data.time}. Get ready to play!`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://bookings/${data.bookingId}`,
          androidChannelId: 'reminders_channel',
          collapseKey: `reminder_${data.bookingId}`,
          data: { bookingId: data.bookingId },
        },
        inbox: { title, body, data: { bookingId: data.bookingId } },
        whatsapp: {
          templateName: 'th_booking_reminder_120_v1',
          languageCode: isHi ? 'hi' : 'en',
          components: makeWhatsAppComponents([
            data.venueName,
            '30',
            data.time,
            data.groundName,
            data.bookingCode,
          ]),
          textFallback: body,
        },
        sms: {
          dltTemplateId: '1407161234567890104',
          text: `TurfHub: Starting in 30 mins! #${data.bookingCode} at ${data.venueName} (${data.time}).`,
        },
      };
    },
  },

  // 5. booking_cancelled_by_owner_player
  booking_cancelled_by_owner_player: {
    key: 'booking_cancelled_by_owner_player',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_booking_cancelled_owner_v1',
    dltTemplateId: '1407161234567890105',
    schema: z.object({
      bookingId: z.string(),
      bookingCode: z.string(),
      venueName: z.string(),
      groundName: z.string(),
      refundRupees: z.string(),
      reason: z.string().optional().default('Turf maintenance'),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi
        ? `बुकिंग रद्द - #${data.bookingCode}`
        : `Booking Cancelled - #${data.bookingCode}`;
      const body = isHi
        ? `${data.venueName} द्वारा अपरिहार्य कारणों से बुकिंग रद्द की गई। आपका पूरा रिफंड (₹${data.refundRupees}) प्रोसेस हो गया है।`
        : `Cancelled by ${data.venueName} due to maintenance. Full refund of ₹${data.refundRupees} initiated.`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://bookings/${data.bookingId}`,
          androidChannelId: 'bookings_channel',
          collapseKey: `cancel_${data.bookingId}`,
          data: { bookingId: data.bookingId },
        },
        inbox: { title, body, data: { bookingId: data.bookingId } },
        whatsapp: {
          templateName: 'th_booking_cancelled_owner_v1',
          languageCode: isHi ? 'hi' : 'en_US',
          components: makeWhatsAppComponents([
            data.bookingCode,
            data.venueName,
            data.refundRupees,
            data.reason,
          ]),
          textFallback: isHi
            ? `बुकिंग #${data.bookingCode} ${data.venueName} द्वारा रद्द की गई (${data.reason})। पूरा रिफंड ₹${data.refundRupees} भेजा गया।`
            : `Booking #${data.bookingCode} was cancelled by ${data.venueName} (${data.reason}). 100% refund of ₹${data.refundRupees} issued.`,
        },
        sms: {
          dltTemplateId: '1407161234567890105',
          text: `TurfHub: Booking #${data.bookingCode} cancelled by turf. ₹${data.refundRupees} refund initiated.`,
        },
      };
    },
  },

  // 6. booking_cancelled_by_player_player
  booking_cancelled_by_player_player: {
    key: 'booking_cancelled_by_player_player',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_booking_cancelled_player_v1',
    dltTemplateId: '1407161234567890106',
    schema: z.object({
      bookingId: z.string(),
      bookingCode: z.string(),
      venueName: z.string(),
      refundRupees: z.string(),
      date: z.string().optional().default('Scheduled date'),
      time: z.string().optional().default('Scheduled slot'),
      refundRef: z.string().optional(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi ? 'बुकिंग रद्द हुई' : 'Booking Cancelled';
      const body = isHi
        ? `आपकी बुकिंग #${data.bookingCode} रद्द कर दी गई है। रिफंड: ₹${data.refundRupees}।`
        : `Your booking #${data.bookingCode} was cancelled. Refund amount: ₹${data.refundRupees}.`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://bookings/${data.bookingId}`,
          androidChannelId: 'bookings_channel',
          collapseKey: `cancel_${data.bookingId}`,
          data: { bookingId: data.bookingId },
        },
        inbox: { title, body, data: { bookingId: data.bookingId } },
        whatsapp: {
          templateName: 'th_booking_cancelled_player_v1',
          languageCode: isHi ? 'hi' : 'en',
          components: makeWhatsAppComponents([
            data.bookingCode,
            data.venueName,
            data.date,
            data.time,
            data.refundRupees,
            data.refundRef || data.bookingCode,
          ]),
          textFallback: body,
        },
      };
    },
  },

  // 7. booking_cancelled_by_player_owner
  booking_cancelled_by_player_owner: {
    key: 'booking_cancelled_by_player_owner',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_booking_cancelled_owner_notify_v1',
    dltTemplateId: '1407161234567890107',
    schema: z.object({
      bookingId: z.string(),
      bookingCode: z.string(),
      venueName: z.string(),
      groundName: z.string(),
      customerName: z.string(),
      date: z.string(),
      time: z.string(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi
        ? `स्लॉट रद्द - #${data.bookingCode}`
        : `Slot Cancelled - #${data.bookingCode}`;
      const body = isHi
        ? `ग्राहक ${data.customerName} ने ${data.groundName} पर ${data.date} (${data.time}) का स्लॉट रद्द किया।`
        : `Customer ${data.customerName} cancelled their slot on ${data.date} at ${data.time}.`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://owner/bookings/${data.bookingId}`,
          androidChannelId: 'owner_bookings_channel',
          collapseKey: `cancel_owner_${data.bookingId}`,
          data: { bookingId: data.bookingId },
        },
        inbox: { title, body, data: { bookingId: data.bookingId } },
        whatsapp: {
          templateName: 'th_booking_cancelled_owner_notify_v1',
          languageCode: isHi ? 'hi' : 'en_US',
          components: makeWhatsAppComponents([
            data.bookingCode,
            data.groundName,
            data.date,
            data.time,
            data.customerName,
          ]),
          textFallback: isHi
            ? `सूचना: बुकिंग #${data.bookingCode} (${data.groundName}, ${data.date} ${data.time}) ग्राहक द्वारा रद्द की गई।`
            : `Notice: Booking #${data.bookingCode} (${data.groundName}, ${data.date} ${data.time}) was cancelled by customer.`,
        },
      };
    },
  },

  // 8. booking_refund_processed
  booking_refund_processed: {
    key: 'booking_refund_processed',
    category: NotificationCategory.REFUNDS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_refund_processed_v1',
    dltTemplateId: '1407161234567890108',
    schema: z.object({
      bookingId: z.string(),
      bookingCode: z.string(),
      refundRupees: z.string(),
      arn: z.string().optional().default('N/A'),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi ? 'रिफंड प्रोसेस हो गया' : 'Refund Processed';
      const body = isHi
        ? `बुकिंग #${data.bookingCode} के लिए ₹${data.refundRupees} का रिफंड आपके बैंक खाते में भेजा जा रहा है।`
        : `Your refund of ₹${data.refundRupees} for booking #${data.bookingCode} has been processed to your original payment method.`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://bookings/${data.bookingId}`,
          androidChannelId: 'refunds_channel',
          data: { bookingId: data.bookingId },
        },
        inbox: { title, body, data: { bookingId: data.bookingId } },
        whatsapp: {
          templateName: 'th_refund_processed_v1',
          languageCode: isHi ? 'hi' : 'en_US',
          components: makeWhatsAppComponents([data.bookingCode, data.refundRupees, data.arn]),
          textFallback: isHi
            ? `बुकिंग #${data.bookingCode} का ₹${data.refundRupees} रिफंड प्रोसेस हो गया है (ARN: ${data.arn})।`
            : `Refund of ₹${data.refundRupees} for booking #${data.bookingCode} processed (ARN: ${data.arn}).`,
        },
      };
    },
  },

  // 9. booking_expired
  booking_expired: {
    key: 'booking_expired',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_booking_expired_v1',
    dltTemplateId: '1407161234567890109',
    schema: z.object({
      bookingId: z.string(),
      bookingCode: z.string(),
      venueName: z.string(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi ? 'पेमेंट समय समाप्त' : 'Payment Hold Expired';
      const body = isHi
        ? `बुकिंग #${data.bookingCode} का समय समाप्त हो गया। स्लॉट अब दूसरों के लिए उपलब्ध है।`
        : `Payment hold for booking #${data.bookingCode} at ${data.venueName} expired.`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://bookings/${data.bookingId}`,
          androidChannelId: 'bookings_channel',
          data: { bookingId: data.bookingId },
        },
        inbox: { title, body, data: { bookingId: data.bookingId } },
      };
    },
  },

  // 10. booking_late_payment_refunded
  booking_late_payment_refunded: {
    key: 'booking_late_payment_refunded',
    category: NotificationCategory.REFUNDS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_late_payment_refund_v1',
    dltTemplateId: '1407161234567890110',
    schema: z.object({
      bookingId: z.string(),
      bookingCode: z.string(),
      refundRupees: z.string(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi ? 'देर से किया गया पेमेंट रिफंड हुआ' : 'Late Payment Auto-Refunded';
      const body = isHi
        ? `स्लॉट होल्ड एक्सपायर होने के बाद पेमेंट प्राप्त हुआ। ₹${data.refundRupees} का 100% रिफंड प्रोसेस कर दिया गया है।`
        : `Payment arrived after hold expired. 100% refund of ₹${data.refundRupees} has been auto-initiated.`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://bookings/${data.bookingId}`,
          androidChannelId: 'refunds_channel',
          data: { bookingId: data.bookingId },
        },
        inbox: { title, body, data: { bookingId: data.bookingId } },
        whatsapp: {
          templateName: 'th_late_payment_refund_v1',
          languageCode: isHi ? 'hi' : 'en_US',
          components: makeWhatsAppComponents([data.bookingCode, data.refundRupees]),
          textFallback: isHi
            ? `देर से पेमेंट: स्लॉट अनुपलब्ध होने के कारण बुकिंग #${data.bookingCode} का ₹${data.refundRupees} स्वतः रिफंड किया गया।`
            : `Late payment: Slot unavailable, ₹${data.refundRupees} auto-refunded for booking #${data.bookingCode}.`,
        },
        email: {
          subject: isHi ? 'देर से पेमेंट - स्वतः रिफंड' : 'Late Payment Auto-Refund - TurfHub',
          html: renderBaseEmailHtml({
            title: isHi ? 'देर से किए गए पेमेंट का रिफंड' : 'Late Payment Auto-Refund',
            bodyContentHtml: `
              <p>${
                isHi
                  ? `आपकी बुकिंग <strong>#${data.bookingCode}</strong> का पेमेंट होल्ड समाप्त होने के बाद प्राप्त हुआ।`
                  : `Your payment for booking <strong>#${data.bookingCode}</strong> arrived after the slot hold expired.`
              }</p>
              <p>${
                isHi
                  ? `हमने आपके खाते में <strong>₹${data.refundRupees}</strong> का 100% रिफंड जारी कर दिया है।`
                  : `We have initiated a full refund of <strong>₹${data.refundRupees}</strong> to your account.`
              }</p>
            `,
          }),
          text: `Late payment for booking #${data.bookingCode}. ₹${data.refundRupees} auto-refunded.`,
        },
      };
    },
  },

  // 11. booking_completed_review
  booking_completed_review: {
    key: 'booking_completed_review',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_review_request_v1',
    dltTemplateId: '1407161234567890111',
    schema: z.object({
      bookingId: z.string(),
      bookingCode: z.string(),
      venueName: z.string(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi
        ? `${data.venueName} पर अपने खेल को रेट करें!`
        : `Rate Your Game at ${data.venueName}!`;
      const body = isHi
        ? `खेल कैसा रहा? अन्य खिलाड़ियों की मदद के लिए अपना अनुभव साझा करें।`
        : `How was your match? Share your review to help fellow sports enthusiasts.`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://bookings/${data.bookingId}/review`,
          androidChannelId: 'reviews_channel',
          collapseKey: `review_${data.bookingId}`,
          data: { bookingId: data.bookingId },
        },
        inbox: { title, body, data: { bookingId: data.bookingId } },
        whatsapp: {
          templateName: 'th_review_request_v1',
          languageCode: isHi ? 'hi' : 'en',
          components: makeWhatsAppComponents([data.venueName, data.bookingCode]),
          textFallback: `${title} ${body}`,
        },
      };
    },
  },

  // 12. tenant_approved
  tenant_approved: {
    key: 'tenant_approved',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_tenant_approved_v1',
    dltTemplateId: '1407161234567890112',
    schema: z.object({
      tenantId: z.string(),
      businessName: z.string(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi ? 'खाता स्वीकृत! बधाई हो' : 'Account Approved! Welcome to TurfHub';
      const body = isHi
        ? `बधाई! ${data.businessName} का ऑनबोर्डिंग सत्यापन पूरा हुआ। अब आप अपने वेन्यू लाइव कर सकते हैं।`
        : `Congratulations! ${data.businessName} verification is complete. You can now publish your venues live.`;

      return {
        push: {
          title,
          body,
          deepLink: 'turfhub://owner/dashboard',
          androidChannelId: 'owner_alerts_channel',
        },
        inbox: { title, body, data: { tenantId: data.tenantId } },
        whatsapp: {
          templateName: 'th_tenant_approved_v1',
          languageCode: isHi ? 'hi' : 'en_US',
          components: makeWhatsAppComponents([data.businessName]),
          textFallback: `Congratulations ${data.businessName}! Your TurfHub partner account is approved.`,
        },
        email: {
          subject: 'Account Approved - Welcome to TurfHub!',
          html: renderBaseEmailHtml({
            title: 'Account Approved!',
            bodyContentHtml: `<p>Dear Partner,</p><p>Your turf account <strong>${data.businessName}</strong> has been approved. You are ready to start accepting bookings.</p>`,
            actionButton: { text: 'Open Dashboard', url: 'https://turf-hub-k6zf.vercel.app' },
          }),
          text: `Account Approved! ${data.businessName} is now live on TurfHub.`,
        },
      };
    },
  },

  // 13. tenant_rejected
  tenant_rejected: {
    key: 'tenant_rejected',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_tenant_rejected_v1',
    dltTemplateId: '1407161234567890113',
    schema: z.object({
      tenantId: z.string(),
      businessName: z.string(),
      reason: z.string(),
    }),
    render: (_channel, _lang, data) => {
      const title = 'Account Verification Notice';
      const body = `Verification for ${data.businessName} requires updates: ${data.reason}`;

      return {
        push: {
          title,
          body,
          deepLink: 'turfhub://owner/onboarding',
          androidChannelId: 'owner_alerts_channel',
        },
        inbox: { title, body, data: { tenantId: data.tenantId } },
        whatsapp: {
          templateName: 'th_tenant_rejected_v1',
          languageCode: 'en_US',
          components: makeWhatsAppComponents([data.businessName, data.reason]),
          textFallback: `Verification notice for ${data.businessName}: ${data.reason}`,
        },
        email: {
          subject: 'Verification Update Required - TurfHub',
          html: renderBaseEmailHtml({
            title: 'Action Needed for Verification',
            bodyContentHtml: `<p>Hello,</p><p>We were unable to verify ${data.businessName} due to: <strong>${data.reason}</strong>. Please update your details.</p>`,
            actionButton: {
              text: 'Update Details',
              url: 'https://turf-hub-k6zf.vercel.app/onboarding',
            },
          }),
          text: `Verification update needed for ${data.businessName}: ${data.reason}`,
        },
      };
    },
  },

  // 14. tenant_suspended
  tenant_suspended: {
    key: 'tenant_suspended',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_tenant_suspended_v1',
    dltTemplateId: '1407161234567890114',
    schema: z.object({
      tenantId: z.string(),
      businessName: z.string(),
      reason: z.string(),
    }),
    render: (_channel, _lang, data) => {
      const title = 'Account Suspended';
      const body = `Account for ${data.businessName} has been paused: ${data.reason}`;

      return {
        push: { title, body, androidChannelId: 'owner_alerts_channel' },
        inbox: { title, body, data: { tenantId: data.tenantId } },
        whatsapp: {
          templateName: 'th_tenant_suspended_v1',
          languageCode: 'en_US',
          components: makeWhatsAppComponents([data.businessName, data.reason]),
          textFallback: `Account suspended for ${data.businessName}: ${data.reason}`,
        },
        email: {
          subject: 'Urgent: TurfHub Account Suspended',
          html: renderBaseEmailHtml({
            title: 'Account Suspended',
            bodyContentHtml: `<p>Your partner account <strong>${data.businessName}</strong> was suspended: ${data.reason}. Contact support immediately.</p>`,
          }),
          text: `Account suspended for ${data.businessName}: ${data.reason}`,
        },
      };
    },
  },

  // 15. venue_approved
  venue_approved: {
    key: 'venue_approved',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_venue_approved_v1',
    dltTemplateId: '1407161234567890115',
    schema: z.object({
      venueId: z.string(),
      venueName: z.string(),
    }),
    render: (_channel, _lang, data) => {
      const title = 'Venue Approved!';
      const body = `Your venue "${data.venueName}" has been approved and is now live for bookings.`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://owner/venues/${data.venueId}`,
          androidChannelId: 'owner_alerts_channel',
        },
        inbox: { title, body, data: { venueId: data.venueId } },
        whatsapp: {
          templateName: 'th_venue_approved_v1',
          languageCode: 'en_US',
          components: makeWhatsAppComponents([data.venueName]),
          textFallback: `Venue "${data.venueName}" is approved and live on TurfHub!`,
        },
        email: {
          subject: `Venue Approved: ${data.venueName}`,
          html: renderBaseEmailHtml({
            title: 'Venue is Now Live!',
            bodyContentHtml: `<p>Congratulations! Your venue <strong>${data.venueName}</strong> has been verified and published.</p>`,
          }),
          text: `Venue "${data.venueName}" is now live on TurfHub.`,
        },
      };
    },
  },

  // 16. venue_rejected
  venue_rejected: {
    key: 'venue_rejected',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_venue_rejected_v1',
    dltTemplateId: '1407161234567890116',
    schema: z.object({
      venueId: z.string(),
      venueName: z.string(),
      reason: z.string(),
    }),
    render: (_channel, _lang, data) => {
      const title = 'Venue Review Update';
      const body = `Changes required for "${data.venueName}": ${data.reason}`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://owner/venues/${data.venueId}`,
          androidChannelId: 'owner_alerts_channel',
        },
        inbox: { title, body, data: { venueId: data.venueId } },
        email: {
          subject: `Venue Review Update: ${data.venueName}`,
          html: renderBaseEmailHtml({
            title: 'Venue Review Update',
            bodyContentHtml: `<p>Changes needed for venue <strong>${data.venueName}</strong>: ${data.reason}.</p>`,
          }),
          text: `Venue review update for ${data.venueName}: ${data.reason}`,
        },
      };
    },
  },

  // 17. payout_released
  payout_released: {
    key: 'payout_released',
    category: NotificationCategory.PAYOUTS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_payout_released_v1',
    dltTemplateId: '1407161234567890117',
    schema: z.object({
      tenantId: z.string(),
      amountRupees: z.string(),
      bookingCode: z.string(),
    }),
    render: (_channel, _lang, data) => {
      const title = 'Payout Released';
      const body = `Settlement of ₹${data.amountRupees} for booking #${data.bookingCode} has been released to your bank account.`;

      return {
        push: { title, body, androidChannelId: 'payouts_channel' },
        inbox: { title, body, data: { bookingCode: data.bookingCode } },
        email: {
          subject: `Payout Released: ₹${data.amountRupees} (#${data.bookingCode})`,
          html: renderBaseEmailHtml({
            title: 'Payout Released',
            bodyContentHtml: `<p>A settlement transfer of <strong>₹${data.amountRupees}</strong> for booking #${data.bookingCode} was released to your linked bank account.</p>`,
          }),
          text: `Payout of ₹${data.amountRupees} released for booking #${data.bookingCode}.`,
        },
      };
    },
  },

  // 18. payout_failed
  payout_failed: {
    key: 'payout_failed',
    category: NotificationCategory.PAYOUTS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_payout_failed_v1',
    dltTemplateId: '1407161234567890118',
    schema: z.object({
      tenantId: z.string(),
      amountRupees: z.string(),
      bookingCode: z.string(),
      reason: z.string(),
    }),
    render: (_channel, _lang, data) => {
      const title = 'Payout Issue Detected';
      const body = `Settlement of ₹${data.amountRupees} for #${data.bookingCode} could not be completed: ${data.reason}`;

      return {
        push: { title, body, androidChannelId: 'payouts_channel' },
        inbox: { title, body, data: { bookingCode: data.bookingCode } },
        email: {
          subject: `Alert: Payout Transfer Failed (#${data.bookingCode})`,
          html: renderBaseEmailHtml({
            title: 'Payout Transfer Failed',
            bodyContentHtml: `<p>Settlement transfer of ₹${data.amountRupees} for booking #${data.bookingCode} encountered an issue: <strong>${data.reason}</strong>.</p>`,
          }),
          text: `Payout transfer failed for #${data.bookingCode}: ${data.reason}`,
        },
      };
    },
  },

  // 19. owner_daily_digest
  owner_daily_digest: {
    key: 'owner_daily_digest',
    category: NotificationCategory.DIGESTS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_owner_daily_digest_v1',
    dltTemplateId: '1407161234567890119',
    schema: z.object({
      tenantId: z.string(),
      date: z.string(),
      bookingsCount: z.number(),
      firstBookingTime: z.string(),
      unsubscribeUrl: z.string().optional(),
    }),
    render: (_channel, _lang, data) => {
      const title = `Today's Schedule: ${data.bookingsCount} Bookings`;
      const body = `You have ${data.bookingsCount} bookings scheduled for today. First match starts at ${data.firstBookingTime}.`;

      return {
        push: {
          title,
          body,
          deepLink: 'turfhub://owner/calendar',
          androidChannelId: 'digest_channel',
        },
        inbox: { title, body },
        email: {
          subject: `Daily Turf Digest - ${data.bookingsCount} Games Today`,
          listUnsubscribe: data.unsubscribeUrl,
          html: renderBaseEmailHtml({
            title: `Daily Turf Digest (${data.date})`,
            bodyContentHtml: `
              <p>Good morning!</p>
              <p>You have <strong>${data.bookingsCount} confirmed bookings</strong> scheduled for today.</p>
              <p>First match kicks off at <strong>${data.firstBookingTime}</strong>.</p>
            `,
            actionButton: {
              text: 'View Day Schedule',
              url: 'https://turf-hub-k6zf.vercel.app/calendar',
            },
            unsubscribeUrl: data.unsubscribeUrl,
          }),
          text: `Today's schedule: ${data.bookingsCount} bookings. First match at ${data.firstBookingTime}.`,
        },
      };
    },
  },

  // 20. admin_alert
  admin_alert: {
    key: 'admin_alert',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_admin_alert_v1',
    dltTemplateId: '1407161234567890120',
    schema: z.object({
      alertKey: z.string(),
      title: z.string(),
      details: z.string(),
      count: z.number().default(1),
    }),
    render: (_channel, _lang, data) => {
      const title = `[ALERT] ${data.title} ${data.count > 1 ? `(${data.count}x)` : ''}`;
      return {
        email: {
          subject: title,
          html: renderBaseEmailHtml({
            title: `System Alert: ${data.title}`,
            bodyContentHtml: `
              <div style="background: #fee2e2; border-left: 4px solid #ef4444; padding: 12px; margin-bottom: 16px;">
                <strong>Alert Key:</strong> ${data.alertKey}<br/>
                <strong>Occurrences:</strong> ${data.count}
              </div>
              <pre style="background: #1f2937; color: #f9fafb; padding: 12px; border-radius: 4px; overflow-x: auto;">${data.details}</pre>
            `,
          }),
          text: `System Alert: ${data.title}\nKey: ${data.alertKey}\nOccurrences: ${data.count}\n\n${data.details}`,
        },
      };
    },
  },

  // 21. booking_team_match_pass
  booking_team_match_pass: {
    key: 'booking_team_match_pass',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_team_match_pass_v1',
    dltTemplateId: '1407161234567890121',
    schema: z.object({
      bookingId: z.string(),
      bookingCode: z.string(),
      hostName: z.string(),
      sport: z.string(),
      venueName: z.string(),
      groundName: z.string(),
      date: z.string(),
      time: z.string(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi
        ? `मैच पास: ${data.venueName} (#${data.bookingCode})`
        : `Match Pass: ${data.venueName} (#${data.bookingCode})`;
      const body = isHi
        ? `${data.hostName} ने आपको ${data.venueName} (${data.groundName}) में ${data.sport} खेलने के लिए आमंत्रित किया है। दिनांक: ${data.date}, समय: ${data.time}।`
        : `Hey champion! ${data.hostName} invited you to play ${data.sport} at ${data.venueName} (${data.groundName}) on ${data.date} at ${data.time}. Pass: https://turf-hub-nine.vercel.app/me/bookings/${data.bookingId}`;

      return {
        inbox: { title, body, data: { bookingId: data.bookingId } },
        whatsapp: {
          templateName: 'th_team_match_pass_v1',
          languageCode: isHi ? 'hi' : 'en',
          components: makeWhatsAppComponents(
            [data.hostName, data.sport, data.venueName, data.date, data.time, data.groundName],
            data.bookingId,
          ),
          textFallback: body,
        },
      };
    },
  },

  // 22. match_participant_added
  match_participant_added: {
    key: 'match_participant_added',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_match_participant_added_v1',
    dltTemplateId: '1407161234567890122',
    schema: z.object({
      matchId: z.string(),
      sport: z.string(),
      venueName: z.string(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi ? 'मैच रोस्टर अपडेट' : 'Added to Match Roster';
      const body = isHi
        ? `आपको ${data.venueName} में ${data.sport} मैच रोस्टर में जोड़ा गया है।`
        : `You were linked to a ${data.sport} match at ${data.venueName}. View scorecard & live updates.`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://matches/${data.matchId}`,
          androidChannelId: 'bookings_channel',
        },
        inbox: { title, body, data: { matchId: data.matchId } },
      };
    },
  },

  // 23. match_completed_result
  match_completed_result: {
    key: 'match_completed_result',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_match_completed_result_v1',
    dltTemplateId: '1407161234567890123',
    schema: z.object({
      matchId: z.string(),
      sport: z.string(),
      venueName: z.string(),
      summary: z.string(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi ? `मैच समाप्त (${data.sport})` : `Match Result (${data.sport})`;
      const body = `${data.venueName}: ${data.summary}`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://matches/${data.matchId}`,
          androidChannelId: 'bookings_channel',
        },
        inbox: { title, body, data: { matchId: data.matchId } },
      };
    },
  },

  // 24. match_result_corrected
  match_result_corrected: {
    key: 'match_result_corrected',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_match_result_corrected_v1',
    dltTemplateId: '1407161234567890124',
    schema: z.object({
      matchId: z.string(),
      revision: z.number(),
      reason: z.string(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi ? 'मैच परिणाम संशोधित' : 'Match Result Corrected';
      const body = isHi
        ? `मैच परिणाम (संशोधन #${data.revision}) अपडेट किया गया: ${data.reason}`
        : `Official scorecard updated (revision #${data.revision}): ${data.reason}`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://matches/${data.matchId}`,
          androidChannelId: 'bookings_channel',
        },
        inbox: { title, body, data: { matchId: data.matchId, revision: data.revision } },
      };
    },
  },

  // 25. match_milestone_push (push-only followed live match milestone alert)
  match_milestone_push: {
    key: 'match_milestone_push',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_match_milestone_v1',
    dltTemplateId: '',
    schema: z.object({
      matchId: z.string(),
      sport: z.string(),
      headlineEn: z.string(),
      headlineHi: z.string().optional(),
      scoreText: z.string().optional(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi ? data.headlineHi || data.headlineEn : data.headlineEn;
      const body = data.scoreText
        ? isHi
          ? `${data.sport} लाइव · ${data.scoreText}`
          : `${data.sport} Live · ${data.scoreText}`
        : data.sport;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://matches/${data.matchId}`,
          androidChannelId: 'live_scores_channel',
        },
      };
    },
  },

  slot_waitlist_available: {
    key: 'slot_waitlist_available',
    category: NotificationCategory.BOOKINGS,
    metaCategory: 'UTILITY',
    metaTemplateName: 'th_waitlist_slot_v1',
    dltTemplateId: '',
    schema: z.object({
      venueId: z.string(),
      venueName: z.string(),
      groundName: z.string(),
      slotId: z.string(),
      date: z.string(),
      time: z.string(),
    }),
    render: (_channel, lang, data) => {
      const isHi = lang === 'hi';
      const title = isHi
        ? `स्लॉट खाली हुआ! · ${data.venueName}`
        : `Slot Released! · ${data.venueName}`;
      const body = isHi
        ? `${data.groundName} पर ${data.date} को ${data.time} का स्लॉट अब बुकिंग के लिए उपलब्ध है।`
        : `The ${data.time} slot on ${data.groundName} (${data.date}) is now open to book.`;

      return {
        push: {
          title,
          body,
          deepLink: `turfhub://venues/${data.venueId}/slots?date=${data.date}`,
          androidChannelId: 'bookings_channel',
          collapseKey: `waitlist_${data.slotId}`,
          data: {
            venueId: data.venueId,
            slotId: data.slotId,
            date: data.date,
          },
        },
        inbox: {
          title,
          body,
          data: {
            venueId: data.venueId,
            slotId: data.slotId,
            date: data.date,
          },
        },
      };
    },
  },

  admin_custom_broadcast: {
    key: 'admin_custom_broadcast',
    category: NotificationCategory.PROMOTIONS,
    metaCategory: 'MARKETING',
    metaTemplateName: 'th_admin_broadcast_v1',
    dltTemplateId: '',
    schema: z.object({
      broadcastId: z.string(),
      title: z.string(),
      body: z.string(),
      deepLink: z.string().optional().default(''),
      androidChannelId: z.string().optional().default('promotions'),
    }),
    render: (_channel, _lang, data) => {
      const deepLink = data.deepLink || '';
      return {
        push: {
          title: data.title,
          body: data.body,
          deepLink: deepLink || undefined,
          androidChannelId: data.androidChannelId || 'promotions',
          collapseKey: `admin_bc_${data.broadcastId}`,
          data: {
            broadcastId: data.broadcastId,
            ...(deepLink ? { deepLink } : {}),
          },
        },
        inbox: {
          title: data.title,
          body: data.body,
          data: {
            broadcastId: data.broadcastId,
            ...(deepLink ? { deepLink } : {}),
          },
        },
      };
    },
  },
};

/**
 * Get template definition by key
 */
export function getTemplate(templateKey: string): TemplateDefinition {
  const def = TEMPLATES[templateKey];
  if (!def) {
    throw new Error(`Unknown templateKey: ${templateKey}`);
  }
  return def;
}

/**
 * Pure template render function
 */
export function renderTemplate(
  templateKey: string,
  channel: NotificationChannel,
  language: string,
  rawData: Record<string, any>,
): RenderedContent {
  const def = TEMPLATES[templateKey];
  if (!def) {
    throw new Error(`Unknown templateKey: ${templateKey}`);
  }

  // Validate data with Zod schema
  const validated = def.schema.parse(rawData);
  const lang: 'en' | 'hi' = language === 'hi' ? 'hi' : 'en';

  return def.render(channel, lang, validated);
}
