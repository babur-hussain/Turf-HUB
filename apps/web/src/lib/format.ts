import { formatInTimeZone } from 'date-fns-tz';
import { parseISO } from 'date-fns';

export interface FormatPaiseOptions {
  locale?: string;
  showZeroPaise?: boolean;
}

/**
 * Formats an integer amount in paise into Indian Rupee string (₹).
 * Never uses floating-point arithmetic.
 *
 * Examples:
 *   formatPaise(120000) => "₹1,200"
 *   formatPaise(120050) => "₹1,200.50"
 *   formatPaise(120000, { showZeroPaise: true }) => "₹1,200.00"
 *   formatPaise(50) => "₹0.50"
 *   formatPaise(0) => "₹0"
 *   formatPaise(-50000) => "-₹500"
 */
export function formatPaise(
  amountPaise: number | undefined | null,
  options: FormatPaiseOptions = {}
): string {
  const safePaise = amountPaise ?? 0;
  if (typeof safePaise !== 'number' || !Number.isInteger(safePaise)) {
    throw new TypeError(`Paise must be an integer, received: ${amountPaise}`);
  }

  const { locale = 'en-IN', showZeroPaise = false } = options;
  const isNegative = safePaise < 0;
  const absPaise = Math.abs(safePaise);

  const rupeesPart = Math.floor(absPaise / 100);
  const paisePart = absPaise % 100;

  // Format rupees with Indian numbering grouping (lakhs, crores)
  const formatter = new Intl.NumberFormat(locale, {
    useGrouping: true,
    maximumFractionDigits: 0,
  });

  const formattedRupees = formatter.format(rupeesPart);

  let formatted = `₹${formattedRupees}`;
  if (paisePart > 0 || showZeroPaise) {
    formatted += `.${paisePart.toString().padStart(2, '0')}`;
  }

  return isNegative ? `-${formatted}` : formatted;
}

/**
 * Formats a Date or ISO date string in a specific timezone using date-fns-tz.
 * Defaults to Asia/Kolkata (Indian Standard Time).
 */
export function formatDateTime(
  date: Date | string | number,
  timezone: string = 'Asia/Kolkata',
  formatStr: string = 'dd MMM yyyy, h:mm a'
): string {
  const d = typeof date === 'string' ? parseISO(date) : new Date(date);
  return formatInTimeZone(d, timezone, formatStr);
}

/**
 * Formats time range (e.g. 18:00 - 19:00) in venue timezone.
 */
export function formatTimeRange(
  startTime: Date | string | number,
  endTime: Date | string | number,
  timezone: string = 'Asia/Kolkata'
): string {
  const startStr = formatDateTime(startTime, timezone, 'h:mm a');
  const endStr = formatDateTime(endTime, timezone, 'h:mm a');
  return `${startStr} - ${endStr}`;
}

/**
 * Checks if the user's browser local timezone differs from the venue's timezone.
 */
export function isTimezoneDifferent(venueTimezone: string): boolean {
  try {
    const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return userTimezone.toLowerCase() !== venueTimezone.toLowerCase();
  } catch {
    return false;
  }
}

/**
 * Formats an Indian E.164 phone number into standard human readable form.
 * e.g., "+919876543210" => "+91 98765 43210"
 */
export function formatPhoneNumber(phone: string): string {
  const cleaned = phone.replace(/\s+/g, '');
  if (cleaned.startsWith('+91') && cleaned.length === 13) {
    return `+91 ${cleaned.slice(3, 8)} ${cleaned.slice(8)}`;
  }
  return phone;
}
