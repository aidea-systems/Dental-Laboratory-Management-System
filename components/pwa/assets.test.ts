import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import messages from "@/messages/hr.json";
import manifest from "@/app/manifest";
import { offlinePage } from "../../scripts/make-app-assets.mjs";

const root = path.resolve(__dirname, "..", "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("the installed application", () => {
  it("has every icon the manifest names", () => {
    const icons = manifest().icons ?? [];
    expect(icons.map((icon) => icon.sizes)).toEqual(["192x192", "512x512", "512x512"]);
    expect(icons.some((icon) => icon.purpose === "maskable")).toBe(true);
    for (const icon of icons) {
      expect(existsSync(path.join(root, "public", icon.src)), icon.src).toBe(true);
    }
    expect(existsSync(path.join(root, "app", "apple-icon.png"))).toBe(true);
  });

  it("opens by itself, at the address that sends each role home", () => {
    const made = manifest();
    expect(made.display).toBe("standalone");
    expect(made.start_url).toBe("/ulaz");
    expect(made.name).toBe("Dentalni laboratorij");
    expect(made.lang).toBe("hr");
  });

  it("has an offline page made from the current texts", () => {
    // Out of date? Run `npm run assets`.
    expect(read("public/offline.html")).toBe(offlinePage(messages));
    expect(read("public/offline.html")).toContain("Nema veze s internetom");
  });

  it("has an offline page that needs nothing but its own icon", () => {
    const page = read("public/offline.html");
    const fetched = [...page.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
    expect(fetched).toEqual(["/icons/icon-192.png"]);
    expect(page).not.toMatch(/<script/);
  });
});

describe("the service worker", () => {
  const worker = read("public/sw.js");
  // The code without its comments.
  const code = worker.replace(/^\s*\/\/.*$/gm, "");

  it("keeps the offline page and one icon, and nothing else", () => {
    const shell = /const SHELL = \[([^\]]+)\]/.exec(code);
    expect(shell?.[1]?.replace(/\s/g, "")).toBe('OFFLINE_PAGE,"/icons/icon-192.png"');
    expect(code).toContain('const OFFLINE_PAGE = "/offline.html"');
  });

  it("never stores an answer of the server (no job data or files on the device)", () => {
    // The only write to a cache is the fixed list, at installation.
    expect(code.match(/\.addAll\(/g)).toHaveLength(1);
    expect(code).not.toMatch(/\.put\(/);
    expect(code).not.toMatch(/\.add\(/);
    expect(code).not.toMatch(/indexedDB|localStorage/);
  });

  it("answers navigations only, from the network first", () => {
    expect(code).toContain('if (event.request.mode !== "navigate") return;');
    expect(code).toContain("fetch(event.request).catch(");
  });

  it("is reachable without a session, like the manifest and the offline page", () => {
    const proxy = read("proxy.ts");
    for (const file of ["manifest.webmanifest", "sw.js", "offline.html"]) {
      expect(proxy, file).toContain(`|${file}|`);
    }
  });
});
