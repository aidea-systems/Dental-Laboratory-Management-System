"use server";

import { createClient as createPlainClient } from "@supabase/supabase-js";
import type { Route } from "next";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { hashInvitationToken, looksLikeInvitationToken } from "@/lib/auth/invitation-token";
import { loginGate, tooManyAttemptsMessage } from "@/lib/auth/login-limit";
import {
  needsSecondStep,
  NEW_PASSWORD_PATH,
  PENDING_PATH,
  safeNextPath,
  SECOND_STEP_PATH,
} from "@/lib/auth/routes";
import { getSessionUser, requireActiveUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireSupabaseEnv } from "@/lib/supabase/env";
import { authErrorMessage, databaseErrorMessage } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { text } from "@/lib/validation/fields";
import {
  errorState,
  formValues,
  invalidState,
  successState,
  type FormState,
} from "@/lib/validation/form-state";
import {
  acceptInvitationSchema,
  forgotPasswordSchema,
  loginSchema,
  newPasswordSchema,
  profileSchema,
  registrationSchema,
} from "./schemas";

/**
 * Runs a block that talks to Supabase and returns its failure message, or null.
 * Anything thrown (the service is down, the project is not connected) becomes the plain
 * "not available right now" sentence. `redirect()` must be called OUTSIDE this helper.
 */
async function attempt(run: () => Promise<string | null>): Promise<string | null> {
  try {
    return await run();
  } catch (error) {
    console.error("Supabase request failed:", error instanceof Error ? error.message : error);
    return t("errors.unavailable");
  }
}

export async function signInAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const parsed = loginSchema.safeParse({
    email: text(formData, "email"),
    password: text(formData, "password"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  // Phase 10: a limit on wrong passwords, per account and per visitor.
  const gate = await loginGate("password", parsed.data.email);
  if (gate.waitSeconds > 0) return errorState(tooManyAttemptsMessage(gate.waitSeconds), values);

  let refused = false;
  const failure = await attempt(async () => {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    refused = Boolean(error);
    return error ? authErrorMessage(error) : null;
  });
  if (failure) {
    // Only an answer of Auth counts as a try; "the service is not available" does not.
    if (refused) await gate.record(false);
    return errorState(failure, values);
  }
  await gate.record(true);

  // The owner has a second step to pass; where they were going travels with them.
  const next = safeNextPath(text(formData, "next"));
  const user = await getSessionUser();
  if (user && needsSecondStep(user)) redirect(secondStepPath(next));

  // "/" sends the user to the home screen of their role, or to the waiting page.
  redirect((next ?? "/") as Route);
}

function secondStepPath(next: string | null): Route {
  return (
    next ? `${SECOND_STEP_PATH}?next=${encodeURIComponent(next)}` : SECOND_STEP_PATH
  ) as Route;
}

/**
 * Self-registration. Whatever this form (or a hand-made request) sends, the database
 * creates a PENDING DENTIST: role and status are set by a trigger, not read from here.
 */
export async function registerAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData);
  const parsed = registrationSchema.safeParse({
    fullName: text(formData, "fullName"),
    email: text(formData, "email"),
    phone: text(formData, "phone"),
    clinicName: text(formData, "clinicName"),
    password: text(formData, "password"),
    passwordConfirm: text(formData, "passwordConfirm"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  // Phase 10: every registration makes the system send an e-mail, so they are counted.
  const gate = await loginGate("email", parsed.data.email);
  if (gate.waitSeconds > 0) return errorState(tooManyAttemptsMessage(gate.waitSeconds), values);
  await gate.record(false);

  let signedIn = false;
  const failure = await attempt(async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        // Display text only. The trigger copies and cuts these; it never reads a role.
        data: {
          full_name: parsed.data.fullName,
          phone: parsed.data.phone ?? "",
          clinic_name: parsed.data.clinicName,
        },
      },
    });
    if (error) return authErrorMessage(error);
    signedIn = Boolean(data.session);
    return null;
  });
  if (failure) return errorState(failure, values);

  if (signedIn) redirect(PENDING_PATH);
  // E-mail confirmation is switched on: there is no session until the link is clicked.
  return successState(t("auth.register.checkEmail"));
}

export async function forgotPasswordAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData);
  const parsed = forgotPasswordSchema.safeParse({ email: text(formData, "email") });
  if (!parsed.success) return invalidState(parsed.error, values);

  // Phase 10: nobody's inbox is filled with reset e-mails from here.
  const gate = await loginGate("email", parsed.data.email);
  if (gate.waitSeconds > 0) return errorState(tooManyAttemptsMessage(gate.waitSeconds), values);
  await gate.record(false);

  const failure = await attempt(async () => {
    const supabase = await createClient();
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email);
    return error ? authErrorMessage(error) : null;
  });
  if (failure) return errorState(failure, values);

  // The same sentence whether or not the address has an account.
  return successState(t("auth.forgot.sent"));
}

/**
 * The link in an e-mail leads to a page with one button, and the button calls this.
 * The one-time code is spent only on that click: mail scanners that open links
 * automatically (common with Outlook) cannot use it up.
 */
export async function confirmEmailLinkAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const tokenHash = text(formData, "tokenHash");
  const type = text(formData, "type");
  if (!tokenHash || (type !== "recovery" && type !== "email")) {
    return errorState(t("auth.confirm.invalid"));
  }

  const failure = await attempt(async () => {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    return error ? t("auth.confirm.invalid") : null;
  });
  if (failure) return errorState(failure);

  // The destination is decided here, never read from the link. A link in an e-mail is one
  // step, like a password: an owner still owes the second one before a new password can
  // be set (Auth refuses the change otherwise).
  if (type === "recovery") {
    const user = await getSessionUser();
    redirect(user && needsSecondStep(user) ? secondStepPath(NEW_PASSWORD_PATH) : NEW_PASSWORD_PATH);
  }
  redirect("/");
}

/** Sets a new password for the signed-in user (reached from the password-reset link). */
export async function setNewPasswordAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = newPasswordSchema.safeParse({
    password: text(formData, "password"),
    passwordConfirm: text(formData, "passwordConfirm"),
  });
  if (!parsed.success) return invalidState(parsed.error);

  const failure = await attempt(async () => {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (!data?.claims?.sub) return t("auth.login.linkInvalid");
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    return error ? authErrorMessage(error) : null;
  });
  if (failure) return errorState(failure);

  redirect("/");
}

/**
 * Accepting an invitation. The person is not signed in, so this is one of the few places
 * that uses the secret key:
 *
 *   1. look the invitation up by the hash of the secret in the link;
 *   2. create the login (a pending dentist, like every new login);
 *   3. redeem the invitation: one database call that marks it used and gives the account
 *      the invited role. If two requests race, only one gets it;
 *   4. if step 3 fails, remove the login from step 2, so nothing half-made is left.
 */
export async function acceptInvitationAction(
  token: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData);
  if (!looksLikeInvitationToken(token)) return errorState(t("auth.invitation.notFound"), values);

  const parsed = acceptInvitationSchema.safeParse({
    fullName: text(formData, "fullName"),
    phone: text(formData, "phone"),
    password: text(formData, "password"),
    passwordConfirm: text(formData, "passwordConfirm"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const tokenHash = hashInvitationToken(token);

  const failure = await attempt(async () => {
    const admin = createAdminClient();

    const invitation = await admin.rpc("get_invitation", { p_token_hash: tokenHash });
    if (invitation.error) return databaseErrorMessage(invitation.error);
    const found = invitation.data[0];
    if (!found) return t("auth.invitation.notFound");
    if (found.state !== "valid") return invitationStateMessage(found.state);

    const created = await admin.auth.admin.createUser({
      email: found.email,
      password: parsed.data.password,
      // The owner chose this address and handed over the link, so it is not confirmed again.
      email_confirm: true,
      user_metadata: { full_name: parsed.data.fullName },
      // Not editable by the user. Tells the sign-up trigger not to notify the owner about
      // "a dentist waiting for approval".
      app_metadata: { onboarding: "invitation" },
    });
    if (created.error) {
      return created.error.code === "email_exists" || created.error.code === "user_already_exists"
        ? t("auth.invitation.emailExists")
        : authErrorMessage(created.error);
    }

    const userId = created.data.user.id;
    const redeemed = await admin.rpc("redeem_invitation", {
      p_token_hash: tokenHash,
      p_user_id: userId,
      p_full_name: parsed.data.fullName,
      p_phone: parsed.data.phone ?? undefined,
    });
    if (redeemed.error) {
      const removed = await admin.auth.admin.deleteUser(userId);
      if (removed.error) {
        console.error("Could not remove a half-made account:", removed.error.message);
      }
      return databaseErrorMessage(redeemed.error);
    }

    // Sign the new user in with their own session; the secret key is not used past here.
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: found.email,
      password: parsed.data.password,
    });
    return error ? authErrorMessage(error) : null;
  });
  if (failure) return errorState(failure, values);

  redirect("/");
}

function invitationStateMessage(state: string): string {
  if (state === "used") return t("auth.invitation.used");
  if (state === "revoked") return t("auth.invitation.revoked");
  return t("auth.invitation.expired");
}

export async function updateProfileAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireActiveUser();
  const values = formValues(formData);
  const parsed = profileSchema.safeParse({
    fullName: text(formData, "fullName"),
    phone: text(formData, "phone"),
  });
  if (!parsed.success) return invalidState(parsed.error, values);

  const failure = await attempt(async () => {
    const supabase = await createClient();
    // Only name and phone can be written; role and status are not grantable columns.
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: parsed.data.fullName, phone: parsed.data.phone })
      .eq("id", user.id);
    return error ? databaseErrorMessage(error) : null;
  });
  if (failure) return errorState(failure, values);

  refresh();
  return successState(t("profile.saved"));
}

export async function changePasswordAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireActiveUser();
  // The login every visitor of the demo shares keeps its password. The database refuses
  // the change as well (the trigger keep_viewer_login); this is the sentence for it.
  if (user.viewOnly) return errorState(t("errors.viewOnly"));
  const parsed = newPasswordSchema.safeParse({
    password: text(formData, "password"),
    passwordConfirm: text(formData, "passwordConfirm"),
  });
  if (!parsed.success) return invalidState(parsed.error);

  const currentPassword = text(formData, "currentPassword");
  if (!currentPassword) {
    return {
      status: "error",
      message: t("errors.formInvalid"),
      fieldErrors: { currentPassword: t("validation.required") },
    };
  }

  const failure = await attempt(async () => {
    // Check the current password with a throwaway client, so this request's own session
    // cookies are not replaced. It stops someone at an unlocked screen; the server-side
    // protection against a stolen session is an Auth setting (see PROGRESS.md, Phase 10).
    const { url, publishableKey } = requireSupabaseEnv();
    const checker = createPlainClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const check = await checker.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (check.error) {
      return check.error.code === "invalid_credentials"
        ? t("profile.currentPasswordWrong")
        : authErrorMessage(check.error);
    }
    await checker.auth.signOut({ scope: "local" });

    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    return error ? authErrorMessage(error) : null;
  });
  if (failure) return errorState(failure);

  return successState(t("profile.passwordSaved"));
}
