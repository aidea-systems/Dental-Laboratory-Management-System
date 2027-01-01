"use server";

import type { Route } from "next";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { hasSecondStep, ROLE_HOME, safeNextPath } from "@/lib/auth/routes";
import { loginGate, tooManyAttemptsMessage } from "@/lib/auth/login-limit";
import { requireAnyRole, requireOwnerBeforeSecondStep } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { authErrorMessage } from "@/lib/supabase/errors";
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
  confirmSetupSchema,
  startSetupSchema,
  verifyCodeSchema,
  type SetupStarted,
} from "./schemas";

// The second step (BUILD_PHASES Phase 10): the owner's, the system administrator's and,
// from 2027-01-01, that of the people of a clinic. Supabase Auth holds the devices and
// checks the codes; a code that is right gives the session the level `aal2`, and the
// database gives such an account its role only then (`private.active_role()`).
//
// The first three actions are what such a person does BEFORE the second step is passed,
// so they ask for `requireOwnerBeforeSecondStep()`. None of them reads or writes anything
// of a laboratory or a clinic: with the session they have, the database would show them
// nothing.

/** Runs a block that talks to Auth; anything thrown becomes the plain "not available". */
async function attempt<Result>(run: () => Promise<Result>): Promise<Result | string> {
  try {
    return await run();
  } catch (error) {
    console.error("Supabase request failed:", error instanceof Error ? error.name : "unknown");
    return t("errors.unavailable");
  }
}

/**
 * Starts adding a device: Auth makes a new key and gives it back as a QR code and as
 * text. Nothing counts until a code from the device is confirmed.
 *
 * Auth itself refuses a second device to a session that has not passed the second step:
 * a person who knows only the password cannot add their own phone.
 */
export async function startSetupAction(
  _previous: FormState<SetupStarted>,
  formData: FormData,
): Promise<FormState<SetupStarted>> {
  const user = await requireOwnerBeforeSecondStep();
  // No device for an account without a second step: where it is switched off (Supabase
  // Auth would ask an owner with a device for its code before a change of password), and
  // for the demo's visitor, whose account everybody shares.
  if (!hasSecondStep(user)) return errorState(t("secondStep.off"));
  const values = formValues(formData);
  const parsed = startSetupSchema.safeParse({ deviceName: text(formData, "deviceName") });
  if (!parsed.success) return invalidState(parsed.error, values);

  const result = await attempt(async () => {
    const supabase = await createClient();
    // A set-up that was started and left: it holds the name and counts towards the limit.
    const { data: existing } = await supabase.auth.mfa.listFactors();
    for (const factor of existing?.all ?? []) {
      if (factor.factor_type === "totp" && factor.status === "unverified") {
        await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }
    }
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: parsed.data.deviceName,
      issuer: t("app.name"),
    });
    if (error) return authErrorMessage(error);
    return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
  });
  if (typeof result === "string") return errorState(result, values);
  return successState(undefined, result);
}

/**
 * Confirms a device with a code it shows. The first device of an account also passes the
 * second step for this session, so the owner goes on into the application; a further
 * device is added from the profile and the page stays.
 */
export async function confirmSetupAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOwnerBeforeSecondStep();
  if (!hasSecondStep(user)) return errorState(t("secondStep.off"));
  const parsed = confirmSetupSchema.safeParse({
    factorId: text(formData, "factorId"),
    code: text(formData, "code"),
  });
  if (!parsed.success) {
    // A broken factor id is not something the person typed: the set-up starts again.
    const issues = parsed.error.issues.map((issue) => issue.path[0]);
    if (issues.includes("factorId")) return errorState(t("secondStep.setup.again"));
    return invalidState(parsed.error);
  }

  const failure = await attempt(async () => {
    const supabase = await createClient();
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: parsed.data.factorId,
      code: parsed.data.code,
    });
    return error ? authErrorMessage(error) : null;
  });
  if (failure) return errorState(failure);

  if (user.secondStep) {
    refresh();
    return successState(t("secondStep.devices.addedMessage"));
  }
  redirect((safeNextPath(text(formData, "next")) ?? ROLE_HOME[user.role]) as Route);
}

/**
 * The second step of signing in: the six digits from one of the owner's devices. The
 * owner does not say which device, so each is asked in turn; there are two or three.
 */
export async function verifyCodeAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOwnerBeforeSecondStep();
  const parsed = verifyCodeSchema.safeParse({ code: text(formData, "code") });
  if (!parsed.success) return invalidState(parsed.error);

  // Phase 10: a code has six digits, so the number of tries is limited.
  const gate = await loginGate("code", user.id);
  if (gate.waitSeconds > 0) return errorState(tooManyAttemptsMessage(gate.waitSeconds));

  let wrong = false;
  const failure = await attempt(async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) return authErrorMessage(error);
    let last: string = t("secondStep.wrongCode");
    for (const factor of data.totp) {
      const { error: refused } = await supabase.auth.mfa.challengeAndVerify({
        factorId: factor.id,
        code: parsed.data.code,
      });
      if (!refused) return null;
      last = authErrorMessage(refused);
    }
    wrong = true;
    return last;
  });
  if (failure) {
    if (wrong) await gate.record(false);
    return errorState(failure);
  }
  await gate.record(true);

  redirect((safeNextPath(text(formData, "next")) ?? ROLE_HOME[user.role]) as Route);
}

/**
 * Removes a device, but never the last one: the owner would be asked for a code that
 * nothing can give. A lost only device is a matter for the recovery procedure
 * (`docs/second-step-recovery.md`), which is not something a session can do.
 */
export async function removeDeviceAction(factorId: string): Promise<FormState> {
  await requireAnyRole("owner", "admin", "dentist");

  const failure = await attempt(async () => {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) return authErrorMessage(error);
    if (!data.totp.some((factor) => factor.id === factorId)) return t("errors.notFoundRecord");
    if (data.totp.length < 2) return t("secondStep.devices.last");
    const { error: refused } = await supabase.auth.mfa.unenroll({ factorId });
    return refused ? authErrorMessage(refused) : null;
  });
  if (failure) return errorState(failure);

  refresh();
  return successState(t("secondStep.devices.removed"));
}
