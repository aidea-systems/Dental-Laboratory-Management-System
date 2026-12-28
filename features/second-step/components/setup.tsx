"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { confirmSetupAction, startSetupAction } from "../actions";
import type { SetupStarted } from "../schemas";
import { CodeInput } from "./code-form";

/**
 * Adding a device in two moves: name it, then scan the QR code and type the code the app
 * shows. The key is on this screen only; leaving the page before the code is confirmed
 * adds nothing.
 *
 * `next` is where the owner goes after setting up the FIRST device (the action then
 * redirects). `onAdded` is called when a further device is added from the profile.
 */
export function SecondStepSetup({
  next,
  defaultName = t("secondStep.setup.defaultDevice"),
  onAdded,
}: {
  next?: string;
  defaultName?: string;
  onAdded?: () => void;
}) {
  const [started, startAction, starting] = useActionState<FormState<SetupStarted>, FormData>(
    startSetupAction,
    idleState,
  );
  const [confirmed, confirmAction, confirming] = useActionState<FormState, FormData>(
    async (previous, formData) => {
      const result = await confirmSetupAction(previous, formData);
      // Called from the action itself: the success may remove what holds this form.
      if (result.status === "success") onAdded?.();
      return result;
    },
    idleState,
  );

  const setup = started.status === "success" ? started.data : undefined;

  if (!setup) {
    return (
      <form action={startAction} noValidate className="flex flex-col gap-4">
        <FormMessage state={started} />
        <Input
          label={t("secondStep.setup.deviceName")}
          hint={t("secondStep.setup.deviceNameHint")}
          name="deviceName"
          maxLength={40}
          defaultValue={started.values?.deviceName ?? defaultName}
          error={started.fieldErrors?.deviceName}
        />
        <Button key="start" type="submit" fullWidth loading={starting}>
          {t("secondStep.setup.start")}
        </Button>
      </form>
    );
  }

  return (
    <form action={confirmAction} noValidate className="flex flex-col gap-4">
      <FormMessage state={confirmed} />
      <input type="hidden" name="factorId" value={setup.factorId} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <p className="text-slate-700">{t("secondStep.setup.scan")}</p>
      {/* A plain <img>: the picture is a data address made by Auth, not a file to optimise. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={setup.qrCode}
        alt={t("secondStep.setup.qrAlt")}
        width={200}
        height={200}
        className="mx-auto size-[200px] rounded-lg border border-slate-200 bg-white p-2"
      />
      <div className="text-sm text-slate-600">
        <p>{t("secondStep.setup.manual")}</p>
        <p
          data-testid="second-step-secret"
          className="mt-1 font-mono text-base break-all text-slate-900 select-all"
        >
          {setup.secret}
        </p>
      </div>
      <p className="text-slate-700">{t("secondStep.setup.enter")}</p>
      <CodeInput error={confirmed.fieldErrors?.code} />
      <Button key="confirm" type="submit" fullWidth loading={confirming}>
        {t("secondStep.setup.confirm")}
      </Button>
    </form>
  );
}
