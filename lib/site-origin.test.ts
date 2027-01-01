import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const { pickOrigin } = await import("./site-origin");

describe("the address of the application, for a link in an e-mail", () => {
  it("is the one set by hand before anything else", () => {
    expect(
      pickOrigin({
        siteUrl: "https://app.primjer.hr/neka/stranica",
        vercelDomain: "projekt.vercel.app",
        requestOrigin: "https://drugdje.example",
      }),
    ).toBe("https://app.primjer.hr");
  });

  it("is Vercel's production domain when none is set, never the request's", () => {
    expect(
      pickOrigin({
        siteUrl: undefined,
        vercelDomain: "projekt.vercel.app",
        requestOrigin: "https://drugdje.example",
      }),
    ).toBe("https://projekt.vercel.app");
  });

  it("is the request's own on the local stack, where neither setting exists", () => {
    expect(
      pickOrigin({ siteUrl: "", vercelDomain: " ", requestOrigin: "http://127.0.0.1:3100" }),
    ).toBe("http://127.0.0.1:3100");
  });

  it("is nothing when nothing usable is known, and never another kind of address", () => {
    expect(pickOrigin({ siteUrl: undefined, vercelDomain: undefined, requestOrigin: null })).toBe(
      null,
    );
    expect(
      pickOrigin({
        siteUrl: "javascript:alert(1)",
        vercelDomain: undefined,
        requestOrigin: "not an address",
      }),
    ).toBe(null);
  });
});
