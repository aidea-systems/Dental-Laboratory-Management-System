// Account set-up through the same doors the application uses: the Auth admin API and the
// database functions. Shared by `npm run setup:owner`, the local stack and the e2e tests.

import { createClient } from "@supabase/supabase-js";
import { createHash, randomBytes } from "node:crypto";
import { OWNER_SECOND_STEP } from "../../lib/auth/second-step-switch.ts";
import { finishSignIn, setUpSecondStep } from "./second-step.mjs";

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** Must stay identical to hashInvitationToken in lib/auth/invitation-token.ts. */
export function hashInvitationToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function adminClient(url, secretKey) {
  return createClient(url, secretKey, noSession);
}

export function publicClient(url, publishableKey) {
  return createClient(url, publishableKey, noSession);
}

function fail(step, error) {
  const detail = error?.code
    ? `${error.message} (${error.code})`
    : (error?.message ?? String(error));
  return new Error(`${step}: ${detail}`);
}

/**
 * Removes a login whose second set-up step failed, so no half-made account stays behind.
 * If even that fails, the caller is told: such an account would be a dentist waiting for
 * approval that nobody asked for.
 */
async function removeHalfMadeLogin(admin, userId, email) {
  const removed = await admin.auth.admin.deleteUser(userId);
  if (!removed.error) return "";
  return (
    ` A login for ${email} was left behind and could not be removed ` +
    `(${removed.error.message}). Delete it in the Supabase dashboard under ` +
    `Authentication > Users.`
  );
}

/**
 * Creates the laboratory owner. Refused by the database when an owner already exists.
 * If the second step fails, the half-made login is removed again.
 */
export async function createOwner({ url, secretKey, email, password, fullName }) {
  const admin = adminClient(url, secretKey);

  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
    app_metadata: { onboarding: "setup" },
  });
  if (created.error) throw fail("Could not create the login", created.error);

  const userId = created.data.user.id;
  const promoted = await admin.rpc("bootstrap_owner", { p_user_id: userId });
  if (promoted.error) {
    const leftover = await removeHalfMadeLogin(admin, userId, email);
    const error = fail("Could not make the account an owner", promoted.error);
    error.message += leftover;
    error.leftover = leftover !== "";
    throw error;
  }
  return userId;
}

/**
 * Creates a system administrator: the account that manages accounts and reads nothing of
 * a laboratory's work (20270122110000_system_admin.sql). There is no other way to become
 * one: nobody is invited as an administrator. If the second step fails, the half-made
 * login is removed again.
 */
export async function createAdmin({ url, secretKey, email, password, fullName }) {
  const admin = adminClient(url, secretKey);

  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
    app_metadata: { onboarding: "setup" },
  });
  if (created.error) throw fail("Could not create the login", created.error);

  const userId = created.data.user.id;
  const promoted = await admin.rpc("bootstrap_admin", { p_user_id: userId });
  if (promoted.error) {
    const leftover = await removeHalfMadeLogin(admin, userId, email);
    const error = fail("Could not make the account a system administrator", promoted.error);
    error.message += leftover;
    error.leftover = leftover !== "";
    throw error;
  }
  return userId;
}

/**
 * Creates the visitor of the demo: an owner that reads what an owner reads and whose every
 * change the database refuses (20270118100000_demo_viewer.sql). For a database of invented
 * data only: whoever has this login reads everything in it.
 */
export async function createDemoViewer({ url, secretKey, email, password, fullName }) {
  const admin = adminClient(url, secretKey);

  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
    app_metadata: { onboarding: "setup" },
  });
  if (created.error) throw fail("Could not create the login of the demo's visitor", created.error);

  const userId = created.data.user.id;
  const made = await admin.rpc("make_demo_viewer", { p_user_id: userId });
  if (made.error) {
    const leftover = await removeHalfMadeLogin(admin, userId, email);
    const error = fail("Could not make the account view-only", made.error);
    error.message += leftover;
    throw error;
  }
  return userId;
}

/**
 * Invites someone as the signed-in `inviter` and accepts the invitation on their behalf.
 * The inviter is an owner for an employee or an accountant of the owner's laboratory, and
 * the system administrator for a dentist (`giveDoctorAccount`). Also used by the e2e
 * tests to make an employee of their own.
 */
export async function inviteAndAccept({
  admin,
  inviter,
  email,
  password,
  fullName,
  role,
  clinicId,
}) {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashInvitationToken(token);

  const invited = await inviter.rpc("create_invitation", {
    p_email: email,
    p_role: role,
    p_full_name: fullName,
    p_token_hash: tokenHash,
    p_clinic_id: clinicId ?? null,
  });
  if (invited.error) throw fail(`Could not invite ${email}`, invited.error);

  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { onboarding: "invitation" },
  });
  if (created.error) throw fail(`Could not create the login for ${email}`, created.error);

  const redeemed = await admin.rpc("redeem_invitation", {
    p_token_hash: tokenHash,
    p_user_id: created.data.user.id,
  });
  if (redeemed.error) {
    const leftover = await removeHalfMadeLogin(admin, created.data.user.id, email);
    const error = fail(`Could not accept the invitation for ${email}`, redeemed.error);
    error.message += leftover;
    throw error;
  }
}

/**
 * Gives a doctor an account in a clinic. Every account of a doctor comes from the system
 * administrator (the owner of the platform, 2026-12-31): where there is one
 * (`administrator`, its signed-in client), it invites into the clinic and the doctor
 * accepts.
 *
 * A hosted demo has one laboratory and no administrator (the invented one is never made
 * on a hosted project). There the doctor is a login that nobody invited: it waits, and
 * the owner approves it into the clinic, which is what an owner does with such a login
 * while there is one laboratory. The login is marked as the seed's own, so no owner is
 * told that somebody waits.
 */
export async function giveDoctorAccount({
  admin,
  administrator,
  owner,
  email,
  password,
  fullName,
  clinicId,
}) {
  if (administrator) {
    await inviteAndAccept({
      admin,
      inviter: administrator,
      email,
      password,
      fullName,
      role: "dentist",
      clinicId,
    });
    return;
  }

  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
    app_metadata: { onboarding: "demo" },
  });
  if (created.error) throw fail(`Could not create the login for ${email}`, created.error);
  const approved = await owner.rpc("approve_dentist", {
    p_profile_id: created.data.user.id,
    p_clinic_id: clinicId,
  });
  if (approved.error) {
    const leftover = await removeHalfMadeLogin(admin, created.data.user.id, email);
    const error = fail(`Could not approve ${email}`, approved.error);
    error.message += leftover;
    throw error;
  }
}

/**
 * One account per role plus a dentist waiting for approval, and optionally a few work types
 * and templates (`catalogue`), all invented. Safe to call
 * again: if the demo owner can already sign in, nothing is changed.
 *
 * The owner signs in in two steps (Phase 10), and nothing of the laboratory can be made
 * without the second one. So the demo owner gets a device here, and the answer carries
 * the owner's signed-in client and the key of that device (`ownerSecret`): whoever signs
 * in as the demo owner afterwards makes the codes from it.
 *
 * The waiting dentist registers the way a visitor does, which on a real Supabase project
 * sends a confirmation e-mail. With `sendNoEmail` the same account is made through the
 * admin API instead (the demo on a hosted project: its addresses do not exist).
 *
 * The demo's doctor signs in in two steps too (2027-01-01) and gets a device in the same
 * way (`dentistSecret`).
 *
 * With `viewer` the demo's view-only visitor is made as well (`createDemoViewer`).
 *
 * With `sysAdmin` an invented system administrator is made too, with a device of its own
 * (`adminSecret`). For a stack on this computer and the tests only: on a hosted project
 * the administrator is a real person (`npm run setup:admin`). It is that administrator
 * who gives the demo's dentist the account (`giveDoctorAccount`), and the answer carries
 * its signed-in client (`administrator`) for whoever adds more dentists.
 *
 * With `laboratoryName` (and `sysAdmin`) that administrator gives the one laboratory
 * there is its name, the way the page "Laboratoriji" renames one.
 *
 * With `secondLaboratory` (and `sysAdmin`) that administrator makes a second, empty
 * laboratory the way the page "Laboratoriji" does, and its owner accepts the invitation
 * and gets a device. It is made after the demo's visitor and before the dentist who
 * waits: from then on there are two laboratories, and whatever belonged to "the one
 * laboratory" belongs to nobody until somebody says whose it is.
 */
/**
 * A laboratory, opened as the administrator's page "Laboratoriji" opens one: the
 * laboratory and the invitation of its owner in one step, then the owner accepts and
 * gets a device. `tier` is "Paket" of the form: a full laboratory unless it says free.
 * Answers with the owner's own session, past the second step. For a stack on this
 * computer only: it needs the invented administrator.
 */
export async function openLaboratory({
  admin,
  administrator,
  url,
  publishableKey,
  password,
  laboratory,
}) {
  const token = randomBytes(32).toString("base64url");
  const made = await administrator.rpc("create_laboratory", {
    p_name: laboratory.name,
    p_owner_email: laboratory.owner.email,
    p_owner_name: laboratory.owner.fullName,
    p_token_hash: hashInvitationToken(token),
    p_tier: laboratory.tier ?? "full",
  });
  if (made.error) throw fail(`Could not make the laboratory ${laboratory.name}`, made.error);

  const login = await admin.auth.admin.createUser({
    email: laboratory.owner.email,
    password,
    email_confirm: true,
    app_metadata: { onboarding: "invitation" },
  });
  if (login.error)
    throw fail(`Could not create the login of ${laboratory.owner.email}`, login.error);
  const accepted = await admin.rpc("redeem_invitation", {
    p_token_hash: hashInvitationToken(token),
    p_user_id: login.data.user.id,
  });
  if (accepted.error) throw fail(`${laboratory.owner.email} could not accept`, accepted.error);

  const owner = publicClient(url, publishableKey);
  const signed = await owner.auth.signInWithPassword({ email: laboratory.owner.email, password });
  if (signed.error) throw fail(`${laboratory.owner.email} could not sign in`, signed.error);
  if (OWNER_SECOND_STEP) {
    await setUpSecondStep(owner, { deviceName: "Demo", issuer: laboratory.name });
  }
  return owner;
}

export async function seedDemoAccounts({
  url,
  publishableKey,
  secretKey,
  accounts,
  password,
  clinicName,
  catalogue,
  sendNoEmail = false,
  viewer = null,
  sysAdmin = /** @type {{ email: string, fullName: string } | null} */ (null),
  laboratoryName = /** @type {string | null} */ (null),
  secondLaboratory = /** @type {{ name: string, owner: { email: string, fullName: string } } | null} */ (
    null
  ),
}) {
  const owner = publicClient(url, publishableKey);

  const existing = await owner.auth.signInWithPassword({ email: accounts.owner.email, password });
  if (!existing.error) return { created: false };

  await createOwner({
    url,
    secretKey,
    email: accounts.owner.email,
    password,
    fullName: accounts.owner.fullName,
  });

  const signedIn = await owner.auth.signInWithPassword({ email: accounts.owner.email, password });
  if (signedIn.error) throw fail("The new owner could not sign in", signedIn.error);
  // No device where the second step is switched off (lib/auth/second-step-switch.ts).
  const secondStep = OWNER_SECOND_STEP
    ? await setUpSecondStep(owner, { deviceName: "Demo", issuer: clinicName })
    : null;

  const clinic = await owner.from("clinics").insert({ name: clinicName }).select("id").single();
  if (clinic.error) throw fail("Could not create the demo clinic", clinic.error);

  const admin = adminClient(url, secretKey);
  // The laboratory's own people are the owner's to invite.
  const invite = (account, role) =>
    inviteAndAccept({
      admin,
      inviter: owner,
      password,
      role,
      clinicId: undefined,
      email: account.email,
      fullName: account.fullName,
    });

  await invite(accounts.employee, "employee");
  await invite(accounts.accountant, "accountant");

  // The visitor of the demo, where one is asked for.
  if (viewer) {
    await createDemoViewer({
      url,
      secretKey,
      password,
      email: viewer.email,
      fullName: viewer.fullName,
    });
  }

  // The invented system administrator, where one is asked for: it signs in in two steps
  // as the owner does, so it gets a device here as well.
  let adminSecondStep = null;
  let administrator = null;
  if (sysAdmin) {
    await createAdmin({
      url,
      secretKey,
      password,
      email: sysAdmin.email,
      fullName: sysAdmin.fullName,
    });
    const client = publicClient(url, publishableKey);
    const entered = await client.auth.signInWithPassword({ email: sysAdmin.email, password });
    if (entered.error) throw fail("The new administrator could not sign in", entered.error);
    if (OWNER_SECOND_STEP) {
      adminSecondStep = await setUpSecondStep(client, { deviceName: "Demo", issuer: clinicName });
    }
    administrator = client;

    // The first laboratory came from a migration, which had no name for it yet.
    if (laboratoryName) {
      const first = await client.from("laboratories").select("id").single();
      if (first.error) throw fail("Could not read the laboratory", first.error);
      const renamed = await client.rpc("rename_laboratory", {
        p_laboratory_id: first.data.id,
        p_name: laboratoryName,
      });
      if (renamed.error) throw fail("Could not name the laboratory", renamed.error);
    }

    // The second laboratory, made as the administrator's page makes one.
    if (secondLaboratory) {
      await openLaboratory({
        admin,
        administrator: client,
        url,
        publishableKey,
        password,
        laboratory: secondLaboratory,
      });
    }
  }

  // The clinic's doctor: an account of a doctor is the administrator's to give.
  await giveDoctorAccount({
    admin,
    administrator,
    owner,
    password,
    clinicId: clinic.data.id,
    email: accounts.dentist.email,
    fullName: accounts.dentist.fullName,
  });
  // The people of a clinic sign in in two steps as well (2027-01-01), so the demo's
  // doctor gets a device here, as the owner does, and the answer carries its key.
  let dentistSecondStep = null;
  if (OWNER_SECOND_STEP) {
    const doctor = publicClient(url, publishableKey);
    const entered = await doctor.auth.signInWithPassword({
      email: accounts.dentist.email,
      password,
    });
    if (entered.error) throw fail("The demo's doctor could not sign in", entered.error);
    dentistSecondStep = await finishSignIn(doctor, { issuer: clinicName });
  }

  const waiting = {
    full_name: accounts.pending.fullName,
    clinic_name: accounts.pending.clinicName,
  };
  const pending = sendNoEmail
    ? await admin.auth.admin.createUser({
        email: accounts.pending.email,
        password,
        email_confirm: true,
        user_metadata: waiting,
      })
    : await publicClient(url, publishableKey).auth.signUp({
        email: accounts.pending.email,
        password,
        options: { data: waiting },
      });
  if (pending.error) throw fail("Could not register the waiting dentist", pending.error);

  // Something to make a job from: work types and templates, written the way the owner's
  // screens write them.
  for (const name of catalogue?.workTypes ?? []) {
    const added = await owner.from("work_types").insert({ name });
    if (added.error) throw fail(`Could not add the work type ${name}`, added.error);
  }
  for (const template of catalogue?.templates ?? []) {
    const saved = await owner.rpc("save_template", {
      p_name: template.name,
      p_description: template.description,
      p_stages: template.stages,
    });
    if (saved.error) throw fail(`Could not add the template ${template.name}`, saved.error);
  }

  return {
    created: true,
    owner,
    ownerSecret: secondStep?.secret ?? null,
    ownerSecretUri: secondStep?.uri ?? null,
    adminSecret: adminSecondStep?.secret ?? null,
    dentistSecret: dentistSecondStep?.secret ?? null,
    administrator,
  };
}
