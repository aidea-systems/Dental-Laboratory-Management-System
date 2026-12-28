import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  liteTotpSecret,
  otpauthUri,
  totpCode,
  totpMatches,
} from "./totp.mjs";

// The secret of the test vectors in RFC 6238, appendix B: the ASCII text below.
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("one-time codes", () => {
  it("writes and reads a secret the way authenticator apps do", () => {
    expect(RFC_SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode(RFC_SECRET).toString()).toBe("12345678901234567890");
    expect(base32Decode("gezd gnbv-gy3t qojq").toString()).toBe("1234567890");
    expect(() => base32Decode("not base32!")).toThrow();
  });

  it("gives the codes of RFC 6238 (the last six digits of each vector)", () => {
    const vectors: [seconds: number, code: string][] = [
      [59, "287082"],
      [1111111109, "081804"],
      [1111111111, "050471"],
      [1234567890, "005924"],
      [2000000000, "279037"],
      [20000000000, "353130"],
    ];
    for (const [seconds, code] of vectors) {
      expect(totpCode(RFC_SECRET, seconds * 1000), String(seconds)).toBe(code);
    }
  });

  it("accepts the code of this half minute and of its neighbours, and nothing else", () => {
    const now = 1111111111 * 1000;
    expect(totpMatches(RFC_SECRET, "050471", now)).toBe(true);
    expect(totpMatches(RFC_SECRET, " 050 471 ", now)).toBe(true);
    expect(totpMatches(RFC_SECRET, totpCode(RFC_SECRET, now - 30_000), now)).toBe(true);
    expect(totpMatches(RFC_SECRET, totpCode(RFC_SECRET, now + 30_000), now)).toBe(true);
    expect(totpMatches(RFC_SECRET, totpCode(RFC_SECRET, now - 90_000), now)).toBe(false);
    expect(totpMatches(RFC_SECRET, "050472", now)).toBe(false);
    expect(totpMatches(RFC_SECRET, "50471", now)).toBe(false);
    expect(totpMatches(RFC_SECRET, "", now)).toBe(false);
    expect(totpMatches(RFC_SECRET, undefined, now)).toBe(false);
  });

  it("gives the local stack one secret per account and factor", () => {
    const first = liteTotpSecret("Vlasnik@lab.test");
    expect(first).toMatch(/^[A-Z2-7]{32}$/);
    expect(liteTotpSecret("vlasnik@lab.test", 0)).toBe(first);
    expect(liteTotpSecret("vlasnik@lab.test", 1)).not.toBe(first);
    expect(liteTotpSecret("ana@lab.test")).not.toBe(first);
  });

  it("writes the address an authenticator app reads from the QR code", () => {
    expect(otpauthUri({ secret: "ABC", email: "a@lab.test", issuer: "Dentalni laboratorij" })).toBe(
      "otpauth://totp/Dentalni%20laboratorij%3Aa%40lab.test?secret=ABC&issuer=Dentalni%20laboratorij&algorithm=SHA1&digits=6&period=30",
    );
  });
});
