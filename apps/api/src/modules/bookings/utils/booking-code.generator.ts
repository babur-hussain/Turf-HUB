import * as crypto from 'crypto';

// Unambiguous alphabet: excludes 0, 1, I, L, O
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function generateBookingCode(): string {
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ALPHABET[bytes[i]! % ALPHABET.length];
  }
  return `TH-${code}`;
}
