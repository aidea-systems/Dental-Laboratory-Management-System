import "server-only";

/**
 * Sends an e-mail through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email):
 * a POST to /emails with the message as JSON and the key as a bearer token.
 *
 * Two settings switch it on, both the server's alone:
 *
 *   RESEND_API_KEY   the key of the Resend account
 *   EMAIL_FROM       the sender, an address of a domain verified there
 *                    ("Dentalni laboratorij <racuni@primjer.hr>")
 *
 * Without both nothing is sent and nothing that sends is shown (`emailReady`).
 * RESEND_API_URL replaces the service's address: the local stack stands in for it, so the
 * tests and the demo on this computer send nothing to anybody.
 *
 * Nothing of a message is ever written to the log: not the address, not the text.
 */

const DEFAULT_URL = "https://api.resend.com";
/** Resend: "max 40MB per email, after Base64 encoding". Kept under it, with room for the rest. */
const MAX_ENCODED_BYTES = 38 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

export interface EmailAttachment {
  filename: string;
  content: Buffer;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  attachments: EmailAttachment[];
  /** The same key twice within a day sends once (Resend's `Idempotency-Key`). */
  idempotencyKey: string;
}

export type EmailFailure = "not_configured" | "too_large" | "refused" | "unavailable";
export type EmailResult = { ok: true; id: string | null } | { ok: false; reason: EmailFailure };

function settings(): { key: string; from: string; url: string } | null {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!key || !from) return null;
  const url = (process.env.RESEND_API_URL?.trim() || DEFAULT_URL).replace(/\/+$/, "");
  return { key, from, url };
}

/** Whether this server can send e-mail at all. What sends is shown only when it can. */
export function emailReady(): boolean {
  return settings() !== null;
}

export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  const set = settings();
  if (!set) return { ok: false, reason: "not_configured" };

  const attachments = message.attachments.map((file) => ({
    filename: file.filename,
    content: file.content.toString("base64"),
  }));
  const encoded = attachments.reduce((sum, file) => sum + file.content.length, 0);
  if (encoded > MAX_ENCODED_BYTES) return { ok: false, reason: "too_large" };

  let response: Response;
  try {
    response = await fetch(`${set.url}/emails`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${set.key}`,
        "content-type": "application/json",
        "idempotency-key": message.idempotencyKey,
      },
      body: JSON.stringify({
        from: set.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        attachments,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    console.error(
      "The e-mail service could not be reached:",
      error instanceof Error ? error.name : "unknown",
    );
    return { ok: false, reason: "unavailable" };
  }

  if (response.ok) {
    const body = (await response.json().catch(() => null)) as { id?: unknown } | null;
    return { ok: true, id: typeof body?.id === "string" ? body.id : null };
  }

  // The service's own words can repeat the address, so only its status is logged.
  console.error("The e-mail service refused a message: status", response.status);
  if (response.status === 413) return { ok: false, reason: "too_large" };
  // Too many requests, or a fault of the service: worth trying again later. Anything else
  // (a key that is wrong, a sender that is not verified, an address it will not take) is
  // not going to change by itself.
  if (response.status === 429 || response.status >= 500)
    return { ok: false, reason: "unavailable" };
  return { ok: false, reason: "refused" };
}
