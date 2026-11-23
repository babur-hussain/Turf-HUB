import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AlertService } from '../../src/modules/notifications/services/alert.service';

describe('Admin Alert Service 30-Minute Deduplication Window', () => {
  let config: any;
  let sesEmailProvider: any;
  let mockEmailProvider: any;
  let alertService: AlertService;

  beforeEach(() => {
    config = {
      get: vi.fn((key: string) => {
        if (key === 'NOTIFICATIONS_MODE') return 'mock';
        if (key === 'ADMIN_ALERT_EMAILS') return 'admin@turfhub.in';
        return null;
      }),
    };
    sesEmailProvider = {
      sendEmail: vi.fn().mockResolvedValue({ success: true }),
    };
    mockEmailProvider = {
      sendEmail: vi.fn().mockResolvedValue({ success: true }),
    };
    alertService = new AlertService(config, sesEmailProvider, mockEmailProvider);
  });

  it('should emit system alert on initial occurrence', async () => {
    const res = await alertService.triggerAdminAlert(
      'alert_razorpay_gateway_failure',
      'Razorpay Gateway Failure',
      '502 Bad Gateway from Razorpay API',
    );

    expect(res.sent).toBe(true);
    expect(res.suppressedCount).toBe(0);
    expect(mockEmailProvider.sendEmail).toHaveBeenCalledTimes(1);
    expect(mockEmailProvider.sendEmail).toHaveBeenCalledWith(
      'admin@turfhub.in',
      expect.objectContaining({
        subject: expect.stringContaining('Razorpay Gateway Failure'),
      }),
      expect.any(String),
    );
  });

  it('should suppress repeated alerts within 30-minute window and increment count', async () => {
    // 1st occurrence
    const res1 = await alertService.triggerAdminAlert(
      'alert_queue_stalled',
      'Notification Queue Stalled',
      'Redis latency spike',
    );

    // 2nd occurrence
    const res2 = await alertService.triggerAdminAlert(
      'alert_queue_stalled',
      'Notification Queue Stalled',
      'Redis latency spike',
    );

    // 3rd occurrence
    const res3 = await alertService.triggerAdminAlert(
      'alert_queue_stalled',
      'Notification Queue Stalled',
      'Redis latency spike',
    );

    expect(res1.sent).toBe(true);
    expect(res2.sent).toBe(false);
    expect(res2.suppressedCount).toBe(1);
    expect(res3.sent).toBe(false);
    expect(res3.suppressedCount).toBe(2);

    // Sent to provider only once!
    expect(mockEmailProvider.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('should allow alert through once 30-minute window has elapsed', async () => {
    let currentTime = 1000000;
    vi.spyOn(Date, 'now').mockImplementation(() => currentTime);

    // Initial alert at T=0
    const res1 = await alertService.triggerAdminAlert(
      'alert_ses_bounce_spike',
      'SES Bounce Rate High',
      'Bounce rate exceeded 5%',
    );
    expect(res1.sent).toBe(true);
    expect(mockEmailProvider.sendEmail).toHaveBeenCalledTimes(1);

    // Alert at T = 10 mins (within 30 mins)
    currentTime += 10 * 60 * 1000;
    const resMid = await alertService.triggerAdminAlert(
      'alert_ses_bounce_spike',
      'SES Bounce Rate High',
      'Bounce rate exceeded 5%',
    );
    expect(resMid.sent).toBe(false);
    expect(mockEmailProvider.sendEmail).toHaveBeenCalledTimes(1);

    // Advance beyond 30 minutes (T = 31 mins)
    currentTime += 21 * 60 * 1000;
    const resAfterExpiry = await alertService.triggerAdminAlert(
      'alert_ses_bounce_spike',
      'SES Bounce Rate High',
      'Bounce rate exceeded 5%',
    );

    expect(resAfterExpiry.sent).toBe(true);
    expect(resAfterExpiry.suppressedCount).toBe(1); // 1 previous suppression included
    expect(mockEmailProvider.sendEmail).toHaveBeenCalledTimes(2);

    (Date.now as any).mockRestore();
  });
});
