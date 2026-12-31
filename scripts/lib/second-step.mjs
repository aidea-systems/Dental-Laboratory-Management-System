// The owner's second step, for scripts: the demo seed and the tests set a device up and
// pass a code the way an authenticator app would, and the recovery script removes the
// devices of an owner who has lost them. Everything here goes through the same doors of
// Supabase Auth that the application uses.

import { createClient } from "@supabase/supabase-js";
import { totpCode } from "../lite/totp.mjs";

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

function fail(step, error) {
  const detail = error?.code
    ? `${error.message} (${error.code})`
    : (error?.message ?? String(error));
  return new Error(`${step}: ${detail}`);
}

/**
 * Gives a signed-in account its first device and passes the second step with it, so the
 * client's session is a full one afterwards. Returns the key of the device: whoever is to
 * sign in as this account later needs it (a presenter adds it to an authenticator app).
 *
 * FOR INVENTED ACCOUNTS ONLY. A real owner sets the device up on their own phone, on the
 * screen, and the key never leaves that screen.
 */
export async function setUpSecondStep(client, { deviceName = "Demo", issuer = "Demo" } = {}) {
  const enrolled = await client.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: deviceName,
    issuer,
  });
  if (enrolled.error) throw fail("Could not start the second step", enrolled.error);
  const { secret, uri } = enrolled.data.totp;
  const verified = await client.auth.mfa.challengeAndVerify({
    factorId: enrolled.data.id,
    code: totpCode(secret),
  });
  if (verified.error) throw fail("Could not confirm the second step", verified.error);
  return { secret, uri };
}

/** Passes the second step of a signed-in client with the key of one of its devices. */
export async function passSecondStep(client, secret) {
  const listed = await client.auth.mfa.listFactors();
  if (listed.error) throw fail("Could not read the devices of the second step", listed.error);
  if (listed.data.totp.length === 0) throw new Error("This account has no second step set up");
  let last;
  for (const factor of listed.data.totp) {
    const verified = await client.auth.mfa.challengeAndVerify({
      factorId: factor.id,
      code: totpCode(secret),
    });
    if (!verified.error) return;
    last = verified.error;
  }
  throw fail("The code of the second step was refused", last);
}

/** The login with this address, or null. Reads the list of logins page by page. */
async function loginByEmail(admin, email) {
  const wanted = email.trim().toLowerCase();
  for (let page = 1; ; page += 1) {
    const listed = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (listed.error) throw fail("Could not list the logins", listed.error);
    const found = listed.data.users.find((user) => (user.email ?? "").toLowerCase() === wanted);
    if (found) return found;
    if (listed.data.users.length < 200) return null;
  }
}

/**
 * Recovery (BUILD_PHASES Phase 10): removes every device of the owner's second step, with
 * the secret key. The owner's sessions end, and the next sign-in asks them to set a device
 * up again. The password is not touched, and nothing of the laboratory is.
 *
 * Only the owner and the system administrator have a second step, so for any other
 * account there is nothing to remove and the answer is 0.
 *
 * @returns {Promise<{ removed: number, email: string }>}
 */
export async function resetSecondStep({ url, secretKey, email }) {
  const admin = createClient(url, secretKey, noSession);
  const login = await loginByEmail(admin, email);
  if (!login) throw new Error(`There is no account with the address ${email}.`);

  const listed = await admin.auth.admin.mfa.listFactors({ userId: login.id });
  if (listed.error) throw fail("Could not read the devices", listed.error);
  let removed = 0;
  for (const factor of listed.data.factors) {
    const gone = await admin.auth.admin.mfa.deleteFactor({ id: factor.id, userId: login.id });
    if (gone.error) throw fail("Could not remove a device", gone.error);
    removed += 1;
  }
  return { removed, email: login.email };
}
