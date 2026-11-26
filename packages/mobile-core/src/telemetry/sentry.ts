import { scrubPii } from './analytics';

export interface SentryConfigOptions {
  dsn?: string;
  environment?: string;
  enableInDev?: boolean;
}

export function createSentryBeforeSendHook() {
  return (event: any) => {
    // Scrub user PII
    if (event.user) {
      delete event.user.email;
      delete event.user.username;
      delete event.user.ip_address;
      if (event.user.phone) delete event.user.phone;
    }

    // Scrub request headers
    if (event.request?.headers) {
      delete event.request.headers['authorization'];
      delete event.request.headers['Authorization'];
      delete event.request.headers['x-tenant-id'];
      delete event.request.headers['idempotency-key'];
    }

    // Scrub breadcrumbs
    if (event.breadcrumbs) {
      event.breadcrumbs = event.breadcrumbs.map((crumb: any) => {
        if (crumb.data) {
          crumb.data = scrubPii(crumb.data);
        }
        if (crumb.message) {
          crumb.message = scrubPii(crumb.message);
        }
        return crumb;
      });
    }

    return event;
  };
}
