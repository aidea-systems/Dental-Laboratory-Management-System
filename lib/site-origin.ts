import "server-only";

import { headers } from "next/headers";

/**
 * The address of this application, for a link that leaves it in an e-mail (an
 * invitation). A page knows it from the browser; the server does not always know its own
 * name, so it is asked for in this order:
 *
 *   SITE_URL                        set by hand, when the application has a domain of its own
 *   VERCEL_PROJECT_PRODUCTION_URL   Vercel's own: the production domain, without "https://"
 *   the request's Origin            the local stack and the tests. For a Server Action
 *                                   Next.js has compared it with the host it was sent to.
 *
 * The first two are the server's settings, so on the hosted application no header of a
 * request ever decides where a link in an e-mail leads.
 */
export function pickOrigin(sources: {
  siteUrl: string | undefined;
  vercelDomain: string | undefined;
  requestOrigin: string | null;
}): string | null {
  const vercel = sources.vercelDomain?.trim();
  for (const candidate of [
    sources.siteUrl?.trim(),
    vercel ? `https://${vercel}` : undefined,
    sources.requestOrigin ?? undefined,
  ]) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
      // Not an address: the next one is asked.
    }
  }
  return null;
}

export async function siteOrigin(): Promise<string | null> {
  return pickOrigin({
    siteUrl: process.env.SITE_URL,
    vercelDomain: process.env.VERCEL_PROJECT_PRODUCTION_URL,
    requestOrigin: (await headers()).get("origin"),
  });
}
