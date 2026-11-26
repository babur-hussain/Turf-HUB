/**
 * Formats integer paise into Indian currency representation (e.g. ₹1,200 or ₹1,200.50).
 * Rule: NEVER use floating point math. Money is strictly integer paise.
 */
export function formatPaise(paise?: number | null, showDecimalsWhenZero = false): string {
  if (paise === undefined || paise === null) {
    return '₹0';
  }
  if (typeof paise !== 'number' || !Number.isInteger(paise)) {
    throw new TypeError(`Paise must be an integer, received: ${paise}`);
  }

  const isNegative = paise < 0;
  const absPaise = Math.abs(paise);
  const rupees = Math.floor(absPaise / 100);
  const remainingPaise = absPaise % 100;

  // Format rupees with Indian grouping (e.g. 2,50,000)
  const rupeesStr = rupees.toString();
  let formattedRupees = '';

  if (rupeesStr.length <= 3) {
    formattedRupees = rupeesStr;
  } else {
    const last3 = rupeesStr.substring(rupeesStr.length - 3);
    const rest = rupeesStr.substring(0, rupeesStr.length - 3);
    const paired = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formattedRupees = `${paired},${last3}`;
  }

  const sign = isNegative ? '-' : '';

  if (remainingPaise === 0 && !showDecimalsWhenZero) {
    return `${sign}₹${formattedRupees}`;
  }

  const paiseStr = remainingPaise.toString().padStart(2, '0');
  return `${sign}₹${formattedRupees}.${paiseStr}`;
}

/**
 * Parses a rupee string into integer paise.
 * Guarantees zero floating-point imprecision.
 */
export function parsePaise(rupeeStr: string): number {
  const cleaned = rupeeStr.replace(/[₹, ]/g, '').trim();
  if (!cleaned) return 0;

  const isNegative = cleaned.startsWith('-');
  const numericStr = isNegative ? cleaned.slice(1) : cleaned;

  const parts = numericStr.split('.');
  const rupees = parseInt(parts[0] || '0', 10);
  if (isNaN(rupees)) {
    throw new Error(`Invalid rupee string: ${rupeeStr}`);
  }

  let paise = 0;
  if (parts.length > 1) {
    const paisePart = parts[1].padEnd(2, '0').slice(0, 2);
    paise = parseInt(paisePart, 10);
    if (isNaN(paise)) {
      throw new Error(`Invalid paise part: ${parts[1]}`);
    }
  }

  const totalPaise = rupees * 100 + paise;
  return isNegative ? -totalPaise : totalPaise;
}
