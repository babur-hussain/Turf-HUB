/**
 * Money calculations and helpers storing amounts exclusively as integer paise.
 * 1 Rupee = 100 Paise.
 * Never use floating point for monetary storage or accounting.
 */

export const DEFAULT_PLATFORM_COMMISSION_BPS = 250; // 2.50% (250 basis points)

/**
 * Converts INR rupees to integer paise.
 * Throws error if rupees is negative or NaN.
 */
export function rupeesToPaise(rupees: number | string): number {
  const numericRupees = typeof rupees === 'string' ? Number(rupees) : rupees;

  if (Number.isNaN(numericRupees) || !Number.isFinite(numericRupees)) {
    throw new TypeError(`Invalid rupees value: ${rupees}`);
  }

  if (numericRupees < 0) {
    throw new RangeError(`Rupees amount cannot be negative: ${numericRupees}`);
  }

  // Math.round handles JavaScript IEEE 754 precision quirks (e.g. 10.05 * 100 = 1004.9999999999999)
  return Math.round(numericRupees * 100);
}

/**
 * Converts integer paise to formatted rupee string (e.g., 10050 -> "100.50").
 * Throws error if paise is not an integer or is negative.
 */
export function paiseToRupees(paise: number): string {
  if (!Number.isInteger(paise)) {
    throw new TypeError(`Paise must be an integer, got: ${paise}`);
  }

  if (paise < 0) {
    throw new RangeError(`Paise amount cannot be negative: ${paise}`);
  }

  return (paise / 100).toFixed(2);
}

/**
 * Calculates platform fee in integer paise based on total paise and commission basis points.
 * Fee = round(totalPaise * commissionBps / 10000)
 *
 * @param totalPaise Total transaction amount in paise
 * @param commissionBps Commission in basis points (default: 250 = 2.5%)
 */
export function calcPlatformFee(
  totalPaise: number,
  commissionBps: number = DEFAULT_PLATFORM_COMMISSION_BPS,
): number {
  if (!Number.isInteger(totalPaise)) {
    throw new TypeError(`totalPaise must be an integer, got: ${totalPaise}`);
  }
  if (!Number.isInteger(commissionBps)) {
    throw new TypeError(`commissionBps must be an integer, got: ${commissionBps}`);
  }
  if (totalPaise < 0) {
    throw new RangeError(`totalPaise cannot be negative: ${totalPaise}`);
  }
  if (commissionBps < 0 || commissionBps > 10000) {
    throw new RangeError(
      `commissionBps must be between 0 and 10000 (0% - 100%), got: ${commissionBps}`,
    );
  }

  return Math.round((totalPaise * commissionBps) / 10000);
}

/**
 * Calculates the settlement amount in paise that will transfer to the turf owner.
 * Settlement = totalPaise - platformFee
 */
export function calcSettlementAmount(
  totalPaise: number,
  commissionBps: number = DEFAULT_PLATFORM_COMMISSION_BPS,
): number {
  const fee = calcPlatformFee(totalPaise, commissionBps);
  return totalPaise - fee;
}
