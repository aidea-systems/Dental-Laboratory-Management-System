import { describe, expect, it } from "vitest";
import { formatCode, normalizeCode } from "./code";

describe("normalizeCode", () => {
  it("keeps letters and digits, in capitals, however the code was written", () => {
    expect(normalizeCode("abcd-efgh")).toBe("ABCDEFGH");
    expect(normalizeCode("  AbCd  2345 ")).toBe("ABCD2345");
    expect(normalizeCode("AB.CD/EF_GH")).toBe("ABCDEFGH");
  });

  it("gives nothing for nothing", () => {
    expect(normalizeCode(" - ")).toBe("");
  });
});

describe("formatCode", () => {
  it("shows a code in two halves", () => {
    expect(formatCode("ABCD2345")).toBe("ABCD-2345");
  });

  it("leaves anything that is not a whole code as it is", () => {
    expect(formatCode("ABC")).toBe("ABC");
    expect(formatCode("")).toBe("");
  });

  it("is undone by normalizeCode", () => {
    expect(normalizeCode(formatCode("QRST6789"))).toBe("QRST6789");
  });
});
