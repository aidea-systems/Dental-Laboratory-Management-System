import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { tPlural } from "@/lib/i18n";
import { sendReport } from "@/lib/monitoring/report";
import { scrubText } from "@/lib/monitoring/scrub";
import { createAdminClient } from "@/lib/supabase/admin";

// Login rate limits (BUILD_PHASES Phase 10). The sign-in form is sent to this server, so
// Supabase Auth's own limits see the server's address and not the visitor's. The count
// that matters, per account and per visitor, is kept in the database
// (`login_attempts`), which only the secret key reaches: somebody who is not signed in
// must be counted, and must not be able to read or reset the counter.
//
// This is the third use of the secret key (the owner's decision of 2026-12-28), and it
// does two things with it: asks how long to wait, and records how a try went. Nothing is
// stored as typed: the account and the visitor's address are hashed here first.

/** A sign-in, a code of the second step, or a request that sends an e-mail. */
export type AttemptKind = "password" | "code" | "email";

export interface LoginGate {
  /** 0: go ahead. Otherwise how long this account or this visitor must wait. */
  waitSeconds: number;
  /** Says how the try went. A success starts this visitor's count for the account again. */
  record: (succeeded: boolean) => Promise<void>;
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/**
 * The visitor's network address, as the hosting platform reports it. Vercel sets these
 * headers itself and replaces whatever a visitor sent. On a server of our own, with no
 * proxy in front, a visitor could choose the value: the limit per account still holds
 * then, the limit per address does not.
 */
async function visitorAddress(): Promise<string> {
  const sent = await headers();
  const first = (name: string) => sent.get(name)?.split(",")[0]?.trim();
  return (
    first("x-vercel-forwarded-for") || first("x-forwarded-for") || first("x-real-ip") || "unknown"
  );
}

/** The limiter itself failing is reported, and never keeps anybody out. */
async function unavailable(reason: unknown): Promise<void> {
  await sendReport({
    source: "server",
    name: "LoginLimitUnavailable",
    message: scrubText(reason instanceof Error ? reason.message : String(reason)),
    stack: [],
    route: "lib/auth/login-limit",
    kind: "action",
    release: process.env.NEXT_PUBLIC_APP_VERSION ?? "",
    at: new Date().toISOString(),
  });
}

/**
 * Asks whether this account may be tried by this visitor now. Call `record` with the
 * outcome of the try. If the counter cannot be reached the answer is "go ahead": a broken
 * limiter must not lock the laboratory out, and Auth's own limits still apply.
 */
export async function loginGate(kind: AttemptKind, account: string): Promise<LoginGate> {
  const subject = sha256(`${kind}:${account.trim().toLowerCase()}`);
  const origin = sha256(await visitorAddress());
  const open: LoginGate = { waitSeconds: 0, record: async () => {} };

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("login_wait", {
      p_kind: kind,
      p_subject: subject,
      p_origin: origin,
    });
    if (error) {
      await unavailable(error.message);
      return open;
    }
    return {
      waitSeconds: data ?? 0,
      record: async (succeeded) => {
        const written = await admin.rpc("record_login_attempt", {
          p_kind: kind,
          p_subject: subject,
          p_origin: origin,
          p_succeeded: succeeded,
        });
        if (written.error) await unavailable(written.error.message);
      },
    };
  } catch (error) {
    await unavailable(error);
    return open;
  }
}

/** "Too many attempts. Try again in N minutes." */
export function tooManyAttemptsMessage(waitSeconds: number): string {
  return tPlural("auth.tooManyAttempts", Math.max(1, Math.ceil(waitSeconds / 60)));
}
