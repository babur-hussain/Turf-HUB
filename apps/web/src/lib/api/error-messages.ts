export interface LocalizedError {
  title: { en: string; hi: string };
  description: { en: string; hi: string };
}

export const ERROR_MESSAGES: Record<string, LocalizedError> = {
  SLOT_ALREADY_BOOKED: {
    title: {
      en: 'Slot Unavailable',
      hi: 'स्लॉट अनुपलब्ध है',
    },
    description: {
      en: 'This time slot was just booked by another player. Please select an alternate slot.',
      hi: 'यह स्लॉट किसी अन्य खिलाड़ी द्वारा बुक किया गया है। कृपया कोई अन्य स्लॉट चुनें।',
    },
  },
  SLOT_LOCKED: {
    title: {
      en: 'Slot On Hold',
      hi: 'स्लॉट होल्ड पर है',
    },
    description: {
      en: 'Another player is currently completing checkout for this slot. It may become available in a few minutes if not confirmed.',
      hi: 'कोई अन्य खिलाड़ी इस स्लॉट के लिए भुगतान कर रहा है। यदि पुष्टि नहीं हुई तो यह जल्द ही उपलब्ध हो सकता है।',
    },
  },
  BOOKING_EXPIRED: {
    title: {
      en: 'Hold Expired',
      hi: 'होल्ड समाप्त हो गया',
    },
    description: {
      en: 'Your 10-minute payment hold window expired. Please re-select your slot to continue.',
      hi: 'आपकी 10 मिनट की भुगतान विंडो समाप्त हो गई है। कृपया स्लॉट दोबारा चुनें।',
    },
  },
  PAYMENT_FAILED: {
    title: {
      en: 'Payment Failed',
      hi: 'भुगतान विफल रहा',
    },
    description: {
      en: 'Your payment was not completed by the bank. Any debited amount will be automatically refunded by your bank in 3-5 days.',
      hi: 'बैंक द्वारा भुगतान पूरा नहीं हुआ। कोई भी काटा गया पैसा 3-5 दिनों में आपके बैंक द्वारा वापस कर दिया जाएगा।',
    },
  },
  RATE_LIMITED: {
    title: {
      en: 'Too Many Requests',
      hi: 'बहुत अधिक अनुरोध',
    },
    description: {
      en: 'You are making requests too quickly. Please pause for a few seconds and try again.',
      hi: 'आप बहुत तेज़ी से अनुरोध कर रहे हैं। कृपया कुछ सेकंड प्रतीक्षा करें।',
    },
  },
  TENANT_SUSPENDED: {
    title: {
      en: 'Venue Temporarily Paused',
      hi: 'मैदान अस्थायी रूप से रुका हुआ है',
    },
    description: {
      en: 'This turf venue is currently not accepting bookings. Please check back later.',
      hi: 'यह टर्फ वर्तमान में बुकिंग स्वीकार नहीं कर रहा है। कृपया बाद में पुनः प्रयास करें।',
    },
  },
  INSUFFICIENT_PERMISSIONS: {
    title: {
      en: 'Access Denied',
      hi: 'प्रवेश निषेध',
    },
    description: {
      en: 'You do not have the required permissions to perform this action.',
      hi: 'आपके पास यह कार्रवाई करने की अनुमति नहीं है।',
    },
  },
  SERVER_ERROR: {
    title: {
      en: 'Service Unavailable',
      hi: 'सेवा अनुपलब्ध',
    },
    description: {
      en: 'We encountered an internal error. Please try again or contact support if the issue persists.',
      hi: 'आंतरिक त्रुटि हुई। कृपया पुनः प्रयास करें या सहायता से संपर्क करें।',
    },
  },
};

const DEFAULT_ERROR: LocalizedError = {
  title: {
    en: 'Service Unavailable',
    hi: 'सेवा अनुपलब्ध',
  },
  description: {
    en: 'We encountered an internal error. Please try again or contact support if the issue persists.',
    hi: 'आंतरिक त्रुटि हुई। कृपया पुनः प्रयास करें या सहायता से संपर्क करें।',
  },
};

export function getLocalizedErrorMessage(
  errorCode: string | undefined,
  locale: string = 'en'
): { title: string; description: string } {
  const isHindi = locale === 'hi';
  const entry = errorCode ? ERROR_MESSAGES[errorCode] : undefined;

  if (entry) {
    return {
      title: isHindi ? entry.title.hi : entry.title.en,
      description: isHindi ? entry.description.hi : entry.description.en,
    };
  }

  return {
    title: isHindi ? DEFAULT_ERROR.title.hi : DEFAULT_ERROR.title.en,
    description: isHindi ? DEFAULT_ERROR.description.hi : DEFAULT_ERROR.description.en,
  };
}
