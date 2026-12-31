import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  ENTRY_PATH,
  isPublicPath,
  isSignedOutOnlyPath,
  LOGIN_PATH,
  WEBSITE_PATH,
} from "@/lib/auth/routes";
import type { Database } from "./database.types";
import { supabaseEnv } from "./env";

/**
 * Runs before every page request (see `proxy.ts`). Two jobs:
 *
 *   1. Keep the session alive: an expired access token is refreshed here and the new
 *      cookies are passed both to the page being rendered and back to the browser.
 *   2. A first, cheap filter: no session means no protected page.
 *
 * This is NOT where permissions are decided. Role and status are checked again for every
 * page and action in `lib/auth/session.ts`, and for every row by the database.
 */
export async function updateSession(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const env = supabaseEnv();

  // Not connected to Supabase yet: nobody can be signed in, so nothing protected is served.
  if (!env) {
    return isPublicPath(pathname) ? NextResponse.next({ request }) : redirectToLogin(request);
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient<Database>(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        supabaseResponse = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          supabaseResponse.cookies.set(name, value, options);
        }
        // A response that sets session cookies must never be stored by a shared cache.
        for (const [key, value] of Object.entries(headers ?? {})) {
          supabaseResponse.headers.set(key, value);
        }
      },
    },
  });

  // Do not put code between creating the client and this call: a session that is refreshed
  // here must reach the response below. getClaims() verifies the token; getSession() does
  // not and must never be trusted on the server.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  if (!signedIn && !isPublicPath(pathname)) {
    return withSessionCookies(redirectToLogin(request, `${pathname}${search}`), supabaseResponse);
  }
  // Somebody who is signed in has no use for the sign-in pages or for the website: they
  // are sent to where each account is sent on to its own home.
  if (signedIn && (isSignedOutOnlyPath(pathname) || pathname === WEBSITE_PATH)) {
    const home = request.nextUrl.clone();
    home.pathname = ENTRY_PATH;
    home.search = "";
    return withSessionCookies(NextResponse.redirect(home), supabaseResponse);
  }

  return supabaseResponse;
}

function redirectToLogin(request: NextRequest, returnTo?: string) {
  const url = request.nextUrl.clone();
  url.pathname = LOGIN_PATH;
  url.search = "";
  if (returnTo && returnTo !== WEBSITE_PATH && returnTo !== ENTRY_PATH) {
    url.searchParams.set("next", returnTo);
  }
  return NextResponse.redirect(url);
}

/** A redirect must carry the refreshed session too, or the browser and server fall out of step. */
function withSessionCookies(response: NextResponse, source: NextResponse) {
  for (const cookie of source.cookies.getAll()) response.cookies.set(cookie);
  for (const name of ["cache-control", "expires", "pragma"]) {
    const value = source.headers.get(name);
    if (value) response.headers.set(name, value);
  }
  return response;
}
