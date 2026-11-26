/**
 * Analytics tracking wrapper compliant with DPDP Act.
 * Events are only recorded if user granted consent.
 */

export interface AnalyticsProps {
  [key: string]: string | number | boolean | undefined;
}

export const analytics = {
  track: (eventName: string, properties?: AnalyticsProps) => {
    if (typeof window === 'undefined') return;

    const hasConsent = document.cookie.includes('turfhub_dpdp_consent=granted');
    if (!hasConsent) return;

    if (process.env.NODE_ENV !== 'production') {
      console.log(`[Analytics Event] ${eventName}:`, properties);
    }
  },

  page: (pageName: string, properties?: AnalyticsProps) => {
    analytics.track(`page_view_${pageName}`, properties);
  },
};
