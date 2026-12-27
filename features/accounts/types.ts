/** What the owner needs in order to hand an invitation over. Shown once, never stored. */
export interface InvitationLink {
  token: string;
  fullName: string;
  email: string;
  expiresAt: string;
}
