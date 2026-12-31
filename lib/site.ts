/**
 * The public contact address (the owner, 2026-12-31): nobody registers by themselves,
 * so "Registracija" on the website and "Nemate račun?" on the login page open a message
 * to it. It is the one address of a real person or company in the repository, and it is
 * here because it is meant to be read by everybody.
 */
export const CONTACT_EMAIL = "info@aidea-systems.com";

/** A link that opens the visitor's own mail program with the address filled in. */
export function contactHref(subject?: string): string {
  return subject
    ? `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`
    : `mailto:${CONTACT_EMAIL}`;
}
