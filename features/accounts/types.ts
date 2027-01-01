/**
 * Whether the invitation went out by e-mail: `sent`; `failed` (the service refused or
 * could not be reached: the link is handed over by hand); `off` (this server sends no
 * e-mail).
 */
export type InvitationEmailed = "sent" | "failed" | "off";

/** What the owner needs in order to hand an invitation over. Shown once, never stored. */
export interface InvitationLink {
  token: string;
  fullName: string;
  email: string;
  expiresAt: string;
  emailed: InvitationEmailed;
}
