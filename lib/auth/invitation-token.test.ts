import { describe, expect, it } from "vitest";
import { hashInvitationToken as scriptHash } from "@/scripts/lib/accounts.mjs";
import {
  hashInvitationToken,
  looksLikeInvitationToken,
  newInvitationToken,
} from "./invitation-token";

describe("invitation tokens", () => {
  it("are 256 random bits in a form that is safe inside a link", () => {
    const { token, tokenHash } = newInvitationToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(looksLikeInvitationToken(token)).toBe(true);
    // What the database stores, and what its check constraint expects: 64 hex characters.
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenHash).toBe(hashInvitationToken(token));
    expect(tokenHash).not.toContain(token);
  });

  it("are different every time", () => {
    const tokens = new Set(Array.from({ length: 50 }, () => newInvitationToken().token));
    expect(tokens.size).toBe(50);
  });

  it("anything of another shape is refused without asking the database", () => {
    for (const value of [
      "",
      "kratko",
      "A".repeat(42),
      "A".repeat(44),
      `${"A".repeat(42)}/`,
      `${"A".repeat(42)} `,
    ]) {
      expect(looksLikeInvitationToken(value), JSON.stringify(value)).toBe(false);
    }
  });

  it("hashes exactly as the set-up scripts do (SHA-256, hex)", () => {
    expect(hashInvitationToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    const { token } = newInvitationToken();
    expect(scriptHash(token)).toBe(hashInvitationToken(token));
  });
});
