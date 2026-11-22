import { GatewayFeePolicy, PlatformFeeGstMode, calcPlatformFee } from '@turfhub/shared';

export interface PlatformFeeSplitResult {
  taxableValuePaise: number;
  gstPaise: number;
  platformFeePaise: number; // For inclusive, equals taxable + gst. For exclusive, equals taxableValue.
  totalDeductedFromOwnerPaise: number;
}

export interface OwnerTransferCalculationResult {
  ownerTransferPaise: number;
  routeTransferFeeWithTaxPaise: number;
  gatewayFeeWithTaxPaise: number;
  isWithinGuardRails: boolean;
  guardRailViolationReason?: string;
}

export class PaymentMathHelper {
  /**
   * Calculates the platform fee and its GST breakdown according to GST mode.
   *
   * Mode INCLUSIVE (Default):
   *   platformFeePaise = round(totalPaise * commissionBps / 10000)
   *   taxableValuePaise = round(platformFeePaise * 10000 / (10000 + gstRateBps))
   *   gstPaise = platformFeePaise - taxableValuePaise
   *   totalDeductedFromOwner = platformFeePaise
   *
   * Mode EXCLUSIVE:
   *   taxableValuePaise = round(totalPaise * commissionBps / 10000)
   *   gstPaise = round(taxableValuePaise * gstRateBps / 10000)
   *   platformFeePaise = taxableValuePaise
   *   totalDeductedFromOwner = taxableValuePaise + gstPaise
   */
  static calculatePlatformFeeSplit(
    totalPaise: number,
    commissionBps: number,
    gstMode: PlatformFeeGstMode = PlatformFeeGstMode.INCLUSIVE,
    gstRateBps = 1800,
  ): PlatformFeeSplitResult {
    if (gstMode === PlatformFeeGstMode.EXCLUSIVE) {
      const taxableValuePaise = calcPlatformFee(totalPaise, commissionBps);
      const gstPaise = Math.round((taxableValuePaise * gstRateBps) / 10000);
      const totalDeductedFromOwnerPaise = taxableValuePaise + gstPaise;
      return {
        taxableValuePaise,
        gstPaise,
        platformFeePaise: taxableValuePaise,
        totalDeductedFromOwnerPaise,
      };
    }

    // Default: INCLUSIVE
    const platformFeePaise = calcPlatformFee(totalPaise, commissionBps);
    const taxableValuePaise = Math.round((platformFeePaise * 10000) / (10000 + gstRateBps));
    const gstPaise = platformFeePaise - taxableValuePaise;
    return {
      taxableValuePaise,
      gstPaise,
      platformFeePaise,
      totalDeductedFromOwnerPaise: platformFeePaise,
    };
  }

  /**
   * Computes the net transfer amount to the owner's linked account and route transfer fees.
   *
   * Solves the circularity deterministically when OWNER_BEARS:
   *   BaseAfterPG = total - platformFeeDeducted - gatewayFeeWithTax
   *   feeMultiplier r = (routeFeeBps * (10000 + gstRateBps)) / 100,000,000
   *   T = floor(BaseAfterPG / (1 + r))
   *   routeTransferFeeWithTax = BaseAfterPG - T (equal to ceil(T * r))
   *
   * Guard rails:
   *   0 < ownerTransferPaise <= totalPaise - platformFeePaise
   */
  static calculateOwnerTransfer(params: {
    totalPaise: number;
    platformFeeDeductionPaise: number;
    platformFeeNetPaise: number;
    gatewayFeePolicy: GatewayFeePolicy;
    gatewayFeeWithTaxPaise: number;
    routeFeeBps?: number;
    gstRateBps?: number;
  }): OwnerTransferCalculationResult {
    const {
      totalPaise,
      platformFeeDeductionPaise,
      platformFeeNetPaise,
      gatewayFeePolicy,
      gatewayFeeWithTaxPaise,
      routeFeeBps = 25, // default 0.25% (25 bps)
      gstRateBps = 1800, // default 18% (1800 bps)
    } = params;

    let ownerTransferPaise = 0;
    let routeTransferFeeWithTaxPaise = 0;

    if (gatewayFeePolicy === GatewayFeePolicy.PLATFORM_BEARS) {
      // Platform absorbs gateway fees and route transfer fees
      ownerTransferPaise = totalPaise - platformFeeDeductionPaise;
      routeTransferFeeWithTaxPaise = 0;
    } else {
      // OWNER_BEARS (Default)
      const baseAfterPG = totalPaise - platformFeeDeductionPaise - gatewayFeeWithTaxPaise;

      if (baseAfterPG <= 0) {
        return {
          ownerTransferPaise: 0,
          routeTransferFeeWithTaxPaise: 0,
          gatewayFeeWithTaxPaise,
          isWithinGuardRails: false,
          guardRailViolationReason: `Base amount after platform and gateway fee deduction is non-positive (${baseAfterPG} paise).`,
        };
      }

      // Calculate fee multiplier r = (routeFeeBps * (10000 + gstRateBps)) / 100000000
      const effectiveRouteFeeBps = (routeFeeBps * (10000 + gstRateBps)) / 10000;
      const r = effectiveRouteFeeBps / 10000;

      // Closed-form deterministic transfer: T = floor(baseAfterPG / (1 + r))
      ownerTransferPaise = Math.floor(baseAfterPG / (1 + r));
      routeTransferFeeWithTaxPaise = baseAfterPG - ownerTransferPaise;
    }

    // Guard rails validation
    const maxAllowedTransfer = totalPaise - platformFeeNetPaise;
    let isWithinGuardRails = true;
    let guardRailViolationReason: string | undefined;

    if (ownerTransferPaise <= 0) {
      isWithinGuardRails = false;
      guardRailViolationReason = `Computed owner transfer (${ownerTransferPaise} paise) must be greater than 0.`;
    } else if (ownerTransferPaise > maxAllowedTransfer) {
      isWithinGuardRails = false;
      guardRailViolationReason = `Computed owner transfer (${ownerTransferPaise} paise) exceeds max allowed (${maxAllowedTransfer} paise).`;
    }

    return {
      ownerTransferPaise,
      routeTransferFeeWithTaxPaise,
      gatewayFeeWithTaxPaise,
      isWithinGuardRails,
      guardRailViolationReason,
    };
  }
}

export function calculatePlatformFeeSplit(
  platformFeePaise: number,
  gstMode: PlatformFeeGstMode = PlatformFeeGstMode.INCLUSIVE,
  gstRateBps = 1800,
): { taxableValuePaise: number; gstPaise: number } {
  if (gstMode === PlatformFeeGstMode.EXCLUSIVE) {
    const gstPaise = Math.round((platformFeePaise * gstRateBps) / 10000);
    return { taxableValuePaise: platformFeePaise, gstPaise };
  }
  const taxableValuePaise = Math.round((platformFeePaise * 10000) / (10000 + gstRateBps));
  const gstPaise = platformFeePaise - taxableValuePaise;
  return { taxableValuePaise, gstPaise };
}

export function calculateOwnerTransfer(
  totalPaise: number,
  platformFeePaise: number,
  policy: GatewayFeePolicy = GatewayFeePolicy.OWNER_BEARS,
  routeFeeBps = 25,
  gstRateBps = 1800,
  capturedGatewayFeeWithTax = 0,
): { ownerTransferPaise: number; routeTransferFeeWithTax: number; gatewayFeeWithTax: number } {
  const res = PaymentMathHelper.calculateOwnerTransfer({
    totalPaise,
    platformFeeDeductionPaise: platformFeePaise,
    platformFeeNetPaise: platformFeePaise,
    gatewayFeePolicy: policy,
    gatewayFeeWithTaxPaise: capturedGatewayFeeWithTax,
    routeFeeBps,
    gstRateBps,
  });
  return {
    ownerTransferPaise: res.ownerTransferPaise,
    routeTransferFeeWithTax: res.routeTransferFeeWithTaxPaise,
    gatewayFeeWithTax: capturedGatewayFeeWithTax,
  };
}
