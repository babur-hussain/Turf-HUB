/**
 * Helper utilities for generating WhatsApp deep links, web URLs, and formatted messages.
 */

export interface MatchInviteParams {
  bookingCode: string;
  venueName: string;
  groundName: string;
  sport: string;
  dateStr: string;
  timeStr: string;
  teamName?: string;
  shareUrl?: string;
}

export interface SplitPaymentParams {
  bookingCode: string;
  venueName: string;
  amountRupees: string | number;
  splitUrl: string;
}

export class WhatsAppHelper {
  /**
   * Generates a prefilled WhatsApp match invite link for sharing with friends and squad players.
   */
  static generateMatchInviteText(params: MatchInviteParams): string {
    const teamHeader = params.teamName ? `⚡ Squad: ${params.teamName}\n` : '';
    const linkFooter = params.shareUrl ? `\n\n🎟️ *View Match Pass:* ${params.shareUrl}` : '';

    return (
      `⚽ *Turf Match Invite!* 🏏\n\n` +
      teamHeader +
      `🏟️ *Venue:* ${params.venueName}\n` +
      `⛳ *Pitch:* ${params.groundName} (${params.sport})\n` +
      `📅 *Date:* ${params.dateStr}\n` +
      `⏰ *Time:* ${params.timeStr}\n` +
      `🎫 *Pass Code:* #${params.bookingCode}` +
      linkFooter +
      `\n\nSee you on the pitch! ⚡`
    );
  }

  /**
   * Generates a prefilled WhatsApp split payment invite text.
   */
  static generateSplitPaymentText(params: SplitPaymentParams): string {
    return (
      `🏏 *TurfHub Match Split Payment*\n\n` +
      `Hey! Your share for our turf booking at *${params.venueName}* (#${params.bookingCode}) is *₹${params.amountRupees}*.\n\n` +
      `👉 Tap here to pay your share: ${params.splitUrl}\n\n` +
      `Thanks!`
    );
  }

  /**
   * Creates a wa.me URL with phone and prefilled text.
   */
  static createWhatsAppUrl(phone?: string, text?: string): string {
    const cleanPhone = phone ? phone.replace(/[\s+()-]/g, '') : '';
    const encodedText = text ? encodeURIComponent(text) : '';

    if (cleanPhone) {
      return encodedText
        ? `https://wa.me/${cleanPhone}?text=${encodedText}`
        : `https://wa.me/${cleanPhone}`;
    }

    return encodedText ? `https://wa.me/?text=${encodedText}` : `https://wa.me/`;
  }
}
