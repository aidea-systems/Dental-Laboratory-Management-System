import "server-only";

import { createHash, randomBytes } from "node:crypto";

/**
 * An invitation link carries a random secret. The database stores only its SHA-256, so
 * neither a database backup nor the owner's screen can be used to accept an invitation.
 * (A plain hash is right here: the secret is 256 random bits, not a password to be guessed.)
 */
export function newInvitationToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashInvitationToken(token) };
}

/** Must stay identical to hashInvitationToken in scripts/lib/accounts.mjs. */
export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** The shape of a token made by newInvitationToken. Anything else is not worth a database call. */
export function looksLikeInvitationToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}
