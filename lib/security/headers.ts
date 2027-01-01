// The security headers of every response (BUILD_PHASES Phase 10). The file is read by
// `next.config.ts`, which cannot use the `@/` alias: its one import is a relative one, of
// a file that imports nothing.
//
// The Content Security Policy has no nonce. A nonce needs every page to be rendered on
// request, and this application prerenders the fixed part of each page (Cache Components);
// the Next.js guide names that combination as incompatible and gives this policy for it
// ("Without Nonces"). What it buys: nothing is loaded from, sent to, framed by or posted to
// an address that is not the application's own or its Supabase project.

import { resumableUploadEndpoint } from "../supabase/storage";

export interface SecurityOptions {
  /** The address of the Supabase project: files, pictures and uploads go there. */
  supabaseUrl: string | undefined;
  /** `next dev` needs `eval` (React's debugging) and a websocket (hot reload). */
  development: boolean;
}

/** `https://project.supabase.co` from the project's address, or nothing when it is unusable. */
export function originOf(address: string | undefined): string | null {
  if (!address) return null;
  try {
    const url = new URL(address);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

export function contentSecurityPolicy({ supabaseUrl, development }: SecurityOptions): string {
  const supabase = originOf(supabaseUrl);
  const withSupabase = (sources: string[]) => (supabase ? [...sources, supabase] : sources);
  // A hosted project takes uploads at an address of its own
  // (`<project>.storage.supabase.co`). The policy asks the function that `sendFile` asks,
  // so the two cannot name different addresses: without this one the browser refuses
  // every upload (found on the live site, 2027-01-01).
  const uploads = supabase ? new URL(resumableUploadEndpoint(supabase)).origin : null;

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(development ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    // Pictures of a job come from Storage by a signed link; the QR code of the second
    // step is a `data:` picture; an export is saved from a `blob:`.
    "img-src": withSupabase(["'self'", "blob:", "data:"]),
    "font-src": ["'self'"],
    // Uploads and the files of an export go straight to Storage.
    "connect-src": [
      ...withSupabase(["'self'", ...(development ? ["ws:"] : [])]),
      ...(uploads && uploads !== supabase ? [uploads] : []),
    ],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "frame-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
}

export function securityHeaders(options: SecurityOptions): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(options) },
    // Browsers that ignore `frame-ancestors`.
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // An address of this application can hold an id or the token of an invitation: it is
    // never told to another site.
    { key: "Referrer-Policy", value: "same-origin" },
    // Two years of HTTPS only. Ignored by browsers over plain HTTP (local development).
    { key: "Strict-Transport-Security", value: "max-age=63072000" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    // Nothing here uses these; a photograph is chosen through a file field, which needs
    // no permission of this kind.
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
    },
  ];
}
