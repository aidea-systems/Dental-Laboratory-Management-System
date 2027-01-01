import "server-only";

import { refresh } from "next/cache";
import { hashInvitationToken } from "@/lib/auth/invitation-token";
import { emailReady, sendEmail } from "@/lib/email/send";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { siteOrigin } from "@/lib/site-origin";
import { databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { errorState, successState, type FormState } from "@/lib/validation/form-state";
import type { InvitationEmailed, InvitationLink } from "./types";

/**
 * The invitation by e-mail (the owner of the platform, 2027-01-01: "invitation link to be
 * sent to their mail once i as admin input their information"; BUILD_PHASES D28 allows
 * account e-mails). It goes to the invited address with a fixed text: the link and the
 * day it expires, nothing about who invited or into what. Sent only where e-mail is
 * switched on (`emailReady`); until then, and when the service refuses, the person who
 * invites hands the link over, as before. The same link is never sent twice (the key).
 */
async function emailInvitation(
  invitationId: string,
  token: string,
  email: string,
  expiresAt: string,
): Promise<InvitationEmailed> {
  if (!emailReady()) return "off";
  const origin = await siteOrigin();
  if (!origin) return "failed";
  const result = await sendEmail({
    to: email,
    subject: t("invitations.emailSubject"),
    text: t("invitations.emailBody", {
      link: `${origin}/pozivnica/${token}`,
      date: formatDate(expiresAt),
    }),
    attachments: [],
    // Of the secret only a piece of its hash: a renewed invitation is a new message.
    idempotencyKey: `invitation-${invitationId}-${hashInvitationToken(token).slice(0, 16)}`,
  });
  return result.ok ? "sent" : "failed";
}

/**
 * What the person who made an invitation needs in order to hand it over: read back with
 * their own session, so nobody gets the link of an invitation they may not read. The
 * secret itself was never stored; it is the caller's. Where e-mail is switched on the
 * invitation is sent to the invited address as well, and the answer says whether it was.
 */
export async function invitationLink(
  invitationId: string,
  token: string,
): Promise<FormState<InvitationLink>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invitations")
    .select("full_name, email, expires_at")
    .eq("id", invitationId)
    .single();
  if (error) return errorState(databaseErrorMessage(error));

  const emailed = await emailInvitation(invitationId, token, data.email, data.expires_at);

  refresh();
  return successState(undefined, {
    token,
    fullName: data.full_name,
    email: data.email,
    expiresAt: data.expires_at,
    emailed,
  });
}
