import { execSync } from "node:child_process";
import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security/headers";

/**
 * Which build this is: the commit it is made from. The browser's code and the server's
 * both carry it, so an application that was left open can tell that a newer build is
 * running and offer to refresh (`components/pwa/app-updates.tsx`). The same on every
 * evaluation of this file, which a build does more than once.
 */
function appVersion(): string {
  const given = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.APP_VERSION;
  if (given) return given;
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    // No git here: no update is announced, everything else works.
    return "";
  }
}

const nextConfig: NextConfig = {
  // The development server answers its own tools (the live reload) only to the name it
  // was started under, `localhost`. Opened as 127.0.0.1 (the address the local stack
  // prints), a page then never finishes loading. Development only.
  allowedDevOrigins: ["127.0.0.1"],
  cacheComponents: true,
  partialPrefetching: true,
  typedRoutes: true,
  env: {
    NEXT_PUBLIC_APP_VERSION: appVersion(),
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        // Every response (BUILD_PHASES Phase 10): what a page may load, send and be
        // framed by. The entries below come later, so where they set the same header
        // theirs is the one that counts.
        source: "/(.*)",
        headers: securityHeaders({
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          development: process.env.NODE_ENV === "development",
        }),
      },
      {
        // The service worker (Next.js guide "Progressive Web Apps"): always the latest
        // version, and nothing in it may come from anywhere but this application.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
      {
        // The page shown without a connection is kept by the service worker, not by the
        // browser's own cache: a new text reaches the phone with the next version.
        source: "/offline.html",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
};

export default nextConfig;
