import { describe, it, expect } from 'vitest';
import { GatewayFeePolicy, PlatformFeeGstMode } from '@turfhub/shared';
import { PaymentMathHelper } from '../../src/modules/payments/utils/payment-math.helper';

describe('Payment Math & Fee Policy Tests', () => {
  const totalsToTest = [99, 100, 101, 999, 1000, 1999, 150000, 1000000];
  const commissionBps = 250; // 2.5%
  const gstRateBps = 1800; // 18%
  const routeFeeBps = 25; // 0.25%

  describe('Platform Fee Split (INCLUSIVE vs EXCLUSIVE)', () => {
    it('calculates INCLUSIVE platform fee: fee already contains 18% GST', () => {
      // Example: 100,000 paise (₹1,000) at 250 bps = 2,500 paise
      // taxableValue = round(2500 * 10000 / 11800) = round(2118.64) = 2119 paise
      // gst = 2500 - 2119 = 381 paise
      const res = PaymentMathHelper.calculatePlatformFeeSplit(
        100000,
        commissionBps,
        PlatformFeeGstMode.INCLUSIVE,
        gstRateBps,
      );

      expect(res.platformFeePaise).toBe(2500);
      expect(res.taxableValuePaise).toBe(2119);
      expect(res.gstPaise).toBe(381);
      expect(res.taxableValuePaise + res.gstPaise).toBe(2500);
      expect(res.totalDeductedFromOwnerPaise).toBe(2500);
    });

    it('calculates EXCLUSIVE platform fee: 18% GST is added to owner deduction', () => {
      // Example: 100,000 paise at 250 bps
      // taxableValue = 2,500 paise
      // gst = round(2500 * 1800 / 10000) = 450 paise
      // totalDeductedFromOwner = 2500 + 450 = 2950 paise
      const res = PaymentMathHelper.calculatePlatformFeeSplit(
        100000,
        commissionBps,
        PlatformFeeGstMode.EXCLUSIVE,
        gstRateBps,
      );

      expect(res.platformFeePaise).toBe(2500);
      expect(res.taxableValuePaise).toBe(2500);
      expect(res.gstPaise).toBe(450);
      expect(res.totalDeductedFromOwnerPaise).toBe(2950);
    });
  });

  describe('Owner Transfer Table across totals (OWNER_BEARS and PLATFORM_BEARS)', () => {
    for (const total of totalsToTest) {
      it(`calculates integer transfer and preserves exact balance for total ${total} paise [OWNER_BEARS, INCLUSIVE]`, () => {
        // Assume gateway fee is approx 2% + 18% GST (or 0 for small totals)
        const mockGatewayFeeWithTax = Math.min(Math.round(total * 0.0236), Math.floor(total * 0.5));
        const feeSplit = PaymentMathHelper.calculatePlatformFeeSplit(
          total,
          commissionBps,
          PlatformFeeGstMode.INCLUSIVE,
          gstRateBps,
        );

        const transferRes = PaymentMathHelper.calculateOwnerTransfer({
          totalPaise: total,
          platformFeeDeductionPaise: feeSplit.totalDeductedFromOwnerPaise,
          platformFeeNetPaise: feeSplit.platformFeePaise,
          gatewayFeePolicy: GatewayFeePolicy.OWNER_BEARS,
          gatewayFeeWithTaxPaise: mockGatewayFeeWithTax,
          routeFeeBps,
          gstRateBps,
        });

        // Assert all figures are integers
        expect(Number.isInteger(transferRes.ownerTransferPaise)).toBe(true);
        expect(Number.isInteger(transferRes.routeTransferFeeWithTaxPaise)).toBe(true);

        if (transferRes.isWithinGuardRails) {
          // Verify exact conservation of money:
          // ownerTransfer + deductedPlatformFee + gatewayFee + routeFee == total
          const sum =
            transferRes.ownerTransferPaise +
            feeSplit.totalDeductedFromOwnerPaise +
            mockGatewayFeeWithTax +
            transferRes.routeTransferFeeWithTaxPaise;
          expect(sum).toBe(total);

          // Verify guard rails
          expect(transferRes.ownerTransferPaise).toBeGreaterThan(0);
          expect(transferRes.ownerTransferPaise).toBeLessThanOrEqual(
            total - feeSplit.platformFeePaise,
          );
        } else {
          // If guard rails failed, reason must be set
          expect(transferRes.guardRailViolationReason).toBeDefined();
        }
      });

      it(`calculates integer transfer and preserves balance for total ${total} paise [PLATFORM_BEARS, INCLUSIVE]`, () => {
        const mockGatewayFeeWithTax = Math.min(Math.round(total * 0.0236), Math.floor(total * 0.5));
        const feeSplit = PaymentMathHelper.calculatePlatformFeeSplit(
          total,
          commissionBps,
          PlatformFeeGstMode.INCLUSIVE,
          gstRateBps,
        );

        const transferRes = PaymentMathHelper.calculateOwnerTransfer({
          totalPaise: total,
          platformFeeDeductionPaise: feeSplit.totalDeductedFromOwnerPaise,
          platformFeeNetPaise: feeSplit.platformFeePaise,
          gatewayFeePolicy: GatewayFeePolicy.PLATFORM_BEARS,
          gatewayFeeWithTaxPaise: mockGatewayFeeWithTax,
          routeFeeBps,
          gstRateBps,
        });

        expect(Number.isInteger(transferRes.ownerTransferPaise)).toBe(true);
        expect(transferRes.routeTransferFeeWithTaxPaise).toBe(0);

        if (transferRes.isWithinGuardRails) {
          // In PLATFORM_BEARS, owner gets total - platformFee
          expect(transferRes.ownerTransferPaise).toBe(total - feeSplit.platformFeePaise);
        }
      });
    }

    it('triggers guard rail violation when fee deductions exceed booking total', () => {
      const res = PaymentMathHelper.calculateOwnerTransfer({
        totalPaise: 100,
        platformFeeDeductionPaise: 80,
        platformFeeNetPaise: 80,
        gatewayFeePolicy: GatewayFeePolicy.OWNER_BEARS,
        gatewayFeeWithTaxPaise: 50, // 80 + 50 = 130 > 100
      });

      expect(res.isWithinGuardRails).toBe(false);
      expect(res.ownerTransferPaise).toBe(0);
      expect(res.guardRailViolationReason).toContain('non-positive');
    });
  });
});
