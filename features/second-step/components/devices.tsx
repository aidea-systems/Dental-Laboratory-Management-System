"use client";

import { Plus, Smartphone, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { removeDeviceAction } from "../actions";
import type { SecondStepDevice } from "../schemas";
import { SecondStepSetup } from "./setup";

/** The owner's devices for the second step: what there is, one more, one fewer. */
export function SecondStepDevices({ devices }: { devices: SecondStepDevice[] }) {
  const toast = useToast();
  // The number changes every time the form is opened, so it always starts empty.
  const [adding, setAdding] = useState(0);
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardTitle>{t("secondStep.devices.listLabel")}</CardTitle>
        <CardDescription>{t("secondStep.devices.description")}</CardDescription>
        <ul aria-label={t("secondStep.devices.listLabel")} className="mt-4 flex flex-col gap-3">
          {devices.map((device) => (
            <li
              key={device.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                <Smartphone aria-hidden="true" className="size-6 shrink-0 text-slate-500" />
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">{device.name}</p>
                  <p className="text-sm text-slate-600">
                    {t("secondStep.devices.added", { date: formatDate(device.addedAt) })}
                  </p>
                </div>
              </div>
              <ActionButton
                action={removeDeviceAction.bind(null, device.id)}
                successMessage={t("secondStep.devices.removed")}
                variant="secondary"
                disabled={devices.length < 2}
                confirm={{
                  title: t("secondStep.devices.removeConfirmTitle", { name: device.name }),
                  description: t("secondStep.devices.removeConfirm"),
                  confirmLabel: t("secondStep.devices.remove"),
                  tone: "danger",
                }}
              >
                {t("secondStep.devices.remove")}
                <span className="sr-only"> {device.name}</span>
              </ActionButton>
            </li>
          ))}
        </ul>
        {devices.length < 2 ? (
          <p className="mt-4 flex gap-2 rounded-lg bg-amber-50 p-3 text-amber-900">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <span>{t("secondStep.devices.onlyOne")}</span>
          </p>
        ) : null}
      </Card>

      <Card>
        <CardTitle>{t("secondStep.devices.addTitle")}</CardTitle>
        <div className="mt-4">
          {open ? (
            <SecondStepSetup
              key={adding}
              defaultName=""
              onAdded={() => {
                setOpen(false);
                toast.success(t("secondStep.devices.addedMessage"));
              }}
            />
          ) : (
            <Button
              variant="secondary"
              icon={<Plus aria-hidden="true" />}
              onClick={() => {
                setAdding((count) => count + 1);
                setOpen(true);
              }}
            >
              {t("secondStep.devices.add")}
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
