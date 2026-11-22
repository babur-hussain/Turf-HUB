import { describe, it, expect, beforeEach } from 'vitest';
import { MockPaymentGatewayService } from '../../src/modules/payments/mock/mock-payment-gateway.service';

describe('PaymentGatewayPort & Mock Service Tests', () => {
  let gateway: MockPaymentGatewayService;

  beforeEach(() => {
    gateway = new MockPaymentGatewayService();
  });

  it('creates an order with synthetic ID and correct paise amount', async () => {
    const res = await gateway.createOrder({
      amountPaise: 250000,
      currency: 'INR',
      receipt: 'rec_123',
    });

    expect(res.orderId).toMatch(/^order_mock_/);
    expect(res.amountPaise).toBe(250000);
    expect(res.currency).toBe('INR');
    expect(res.status).toBe('created');
    expect(res.keyId).toBeDefined();
  });

  it('creates refunds with synthetic ID and captures correct refund amount', async () => {
    const res = await gateway.createRefund({
      paymentId: 'pay_mock_123',
      amountPaise: 125000,
    });

    expect(res.refundId).toMatch(/^rfnd_mock_/);
    expect(res.paymentId).toBe('pay_mock_123');
    expect(res.amountPaise).toBe(125000);
    expect(res.status).toBe('processed');
  });

  it('verifies signature correctly', () => {
    expect(gateway.verifyWebhookSignature('{"event":"payment.captured"}', 'valid_sig')).toBe(true);
    expect(
      gateway.verifyWebhookSignature('{"event":"payment.captured"}', 'invalid_signature'),
    ).toBe(false);
  });
});
