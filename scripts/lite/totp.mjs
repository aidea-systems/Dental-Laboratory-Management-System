// Time-based one-time codes (RFC 6238: SHA-1, 30 seconds, 6 digits), the kind every
// authenticator app makes. Used by the stand-in for Supabase Auth, by the demo data and by
// the tests, which have to type a code as the owner would. The application itself never
// computes a code: Supabase checks it.

import { createHmac } from "node:crypto";
import { LITE_JWT_SECRET } from "./config.mjs";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Bytes as the letters an authenticator app accepts (RFC 4648, no padding). */
export function base32Encode(bytes) {
  let bits = "";
  for (const byte of bytes) bits += byte.toString(2).padStart(8, "0");
  let text = "";
  for (let index = 0; index < bits.length; index += 5) {
    text += ALPHABET[Number.parseInt(bits.slice(index, index + 5).padEnd(5, "0"), 2)];
  }
  return text;
}

export function base32Decode(text) {
  let bits = "";
  for (const letter of String(text)
    .toUpperCase()
    .replace(/[\s=-]/g, "")) {
    const value = ALPHABET.indexOf(letter);
    if (value < 0) throw new Error("Not a base32 secret");
    bits += value.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  }
  return Buffer.from(bytes);
}

/** The six digits for a secret at a moment (milliseconds since 1970). */
export function totpCode(secret, at = Date.now(), { digits = 6, stepSeconds = 30 } = {}) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / stepSeconds)));
  const digest = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const number = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 10 ** digits).padStart(digits, "0");
}

/** True for the code of this half minute, the one before and the one after. */
export function totpMatches(secret, code, at = Date.now()) {
  const given = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(given)) return false;
  return [-1, 0, 1].some((step) => totpCode(secret, at + step * 30_000) === given);
}

/**
 * LOCAL STACK ONLY. The secret the stand-in gives the `count`-th factor of an account
 * (0 for the first). Supabase makes a random secret and shows it once; the stand-in makes
 * it from the address, so that a test, or a developer reading /__lite/code, can produce
 * the code of an account somebody else enrolled. That is exactly what a second factor
 * must not allow, and one more reason the local stack must never be deployed.
 */
export function liteTotpSecret(email, count = 0) {
  const digest = createHmac("sha256", LITE_JWT_SECRET)
    .update(`totp:${String(email).toLowerCase()}:${count}`)
    .digest();
  return base32Encode(digest.subarray(0, 20));
}

/** What an authenticator app reads from the QR code. */
export function otpauthUri({ secret, email, issuer }) {
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}
