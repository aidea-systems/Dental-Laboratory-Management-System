// What `npm run demo:reset` checks before it touches anything. Kept apart from the script
// so that the rules can be tested without a database (guard.test.ts).

/** Every demo login ends with this. `.test` is reserved: no such address can exist. */
export const DEMO_EMAIL_DOMAIN = "@lab.test";

/** The project of a hosted Supabase address: `abcd` for `https://abcd.supabase.co`. */
export function projectRefOf(url) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    return null;
  }
  const match = /^([a-z0-9]{15,30})\.supabase\.co$/.exec(host);
  return match ? match[1] : null;
}

/** True for the Docker-free stack and for local Supabase: this computer only. */
export function isLocalAddress(url) {
  try {
    return ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

/**
 * The logins that are not demo logins. A reset is allowed only when this is empty: a
 * project with one real address in it is somebody's laboratory, whatever else it holds.
 * A login without an address counts as real.
 */
export function notDemoLogins(users) {
  return users.filter(
    (user) =>
      typeof user.email !== "string" || !user.email.toLowerCase().endsWith(DEMO_EMAIL_DOMAIN),
  );
}

/**
 * Why a reset must not happen, in one sentence, or null when it may.
 *
 * @param {object} facts
 * @param {string} facts.url          the address in .env.local
 * @param {string | null} facts.linkedRef  the project the Supabase CLI is linked to
 * @param {{ email?: string | null }[]} facts.users  every login of the project
 */
export function refusal({ url, linkedRef, users }) {
  if (isLocalAddress(url)) {
    return (
      "The address in .env.local is this computer. The local stack starts clean every time: " +
      "stop it and run `npm run demo`."
    );
  }
  const ref = projectRefOf(url);
  if (!ref) {
    return `The address in .env.local (${url}) is not a Supabase project. Nothing was changed.`;
  }
  if (!linkedRef) {
    return (
      "The Supabase CLI is not linked to a project (supabase/.temp/project-ref is missing). " +
      "Nothing was changed."
    );
  }
  if (linkedRef.trim() !== ref) {
    return (
      `The Supabase CLI is linked to ${linkedRef.trim()}, and .env.local names ${ref}. ` +
      "They must be the same project. Nothing was changed."
    );
  }
  const real = notDemoLogins(users);
  if (real.length > 0) {
    return (
      `This project holds ${real.length} ${real.length === 1 ? "login that is" : "logins that are"} ` +
      `not a demo account (an address that does not end in ${DEMO_EMAIL_DOMAIN}). ` +
      "A laboratory with real accounts is never reset by this command. Nothing was changed."
    );
  }
  return null;
}
