import { describe, expect, it } from "vitest";
import { parseDemoAddress } from "./address";

describe("the address of the button Demo", () => {
  it("is nothing when the setting is empty", () => {
    expect(parseDemoAddress(undefined)).toBeNull();
    expect(parseDemoAddress("")).toBeNull();
    expect(parseDemoAddress("   ")).toBeNull();
  });

  it("is a page of this site, opened in the same tab", () => {
    expect(parseDemoAddress("/demo")).toEqual({ href: "/demo", external: false });
    expect(parseDemoAddress(" /demo ")).toEqual({ href: "/demo", external: false });
  });

  it("is another site over https, opened in a new tab", () => {
    expect(parseDemoAddress("https://demo.example.test/demo")).toEqual({
      href: "https://demo.example.test/demo",
      external: true,
    });
    expect(parseDemoAddress("http://localhost:3100/demo")).toEqual({
      href: "http://localhost:3100/demo",
      external: true,
    });
  });

  it("refuses what is neither", () => {
    for (const value of [
      "demo",
      "//elsewhere.example.test/demo",
      "/\\elsewhere.example.test",
      "http://demo.example.test/demo",
      "javascript:alert(1)",
      "data:text/html,x",
      "https://user:secret@demo.example.test/",
      "ftp://demo.example.test/",
    ]) {
      expect(parseDemoAddress(value), value).toBeNull();
    }
  });
});
