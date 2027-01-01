import { describe, expect, it } from "vitest";
import { resumableUploadEndpoint } from "../supabase/storage";
import { contentSecurityPolicy, originOf, securityHeaders } from "./headers";

const production = { supabaseUrl: "https://abcdefgh.supabase.co/", development: false };

describe("security headers", () => {
  it("allow the application itself and its Supabase project, nothing else", () => {
    const policy = contentSecurityPolicy(production);
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain(
      "connect-src 'self' https://abcdefgh.supabase.co https://abcdefgh.storage.supabase.co;",
    );
    expect(policy).toContain("img-src 'self' blob: data: https://abcdefgh.supabase.co");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toContain("base-uri 'self'");
    // No wildcard and no other host anywhere.
    expect(policy).not.toContain("*");
    expect(policy.match(/https?:\/\/[^\s;]+/g)).toEqual([
      "https://abcdefgh.supabase.co",
      "https://abcdefgh.supabase.co",
      "https://abcdefgh.storage.supabase.co",
    ]);
  });

  it("let the browser connect to wherever an upload is sent", () => {
    // A hosted project, the local stack, a server of one's own: the address `sendFile`
    // uses must be one the policy allows, or every upload is refused by the browser.
    for (const supabaseUrl of [
      "https://abcdefgh.supabase.co",
      "http://127.0.0.1:54421",
      "https://supabase.example.com",
    ]) {
      const connect = contentSecurityPolicy({ supabaseUrl, development: false })
        .split("; ")
        .find((directive) => directive.startsWith("connect-src "));
      expect(connect?.split(" ")).toContain(new URL(resumableUploadEndpoint(supabaseUrl)).origin);
    }
    // The local stack has one address: it is named once.
    expect(
      contentSecurityPolicy({ supabaseUrl: "http://127.0.0.1:54421", development: false }),
    ).toContain("connect-src 'self' http://127.0.0.1:54421;");
  });

  it("never allow eval in production, and allow it in development only", () => {
    expect(contentSecurityPolicy(production)).not.toContain("unsafe-eval");
    expect(contentSecurityPolicy({ ...production, development: true })).toContain(
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    );
  });

  it("fall back to the application alone when the project's address is unusable", () => {
    expect(originOf(undefined)).toBeNull();
    expect(originOf("not an address")).toBeNull();
    expect(originOf("javascript:alert(1)")).toBeNull();
    expect(contentSecurityPolicy({ supabaseUrl: "", development: false })).toContain(
      "connect-src 'self';",
    );
  });

  it("come as a set: framing, sniffing, referrer, HTTPS and device permissions", () => {
    const headers = new Map(
      securityHeaders(production).map((header) => [header.key, header.value]),
    );
    expect([...headers.keys()].sort()).toEqual([
      "Content-Security-Policy",
      "Cross-Origin-Opener-Policy",
      "Permissions-Policy",
      "Referrer-Policy",
      "Strict-Transport-Security",
      "X-Content-Type-Options",
      "X-Frame-Options",
    ]);
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Referrer-Policy")).toBe("same-origin");
    expect(headers.get("Permissions-Policy")).toContain("camera=()");
  });
});
