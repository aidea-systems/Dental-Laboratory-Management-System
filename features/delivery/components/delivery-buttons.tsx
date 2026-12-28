"use client";

import { Archive, ArchiveRestore, PackageCheck, Truck, Undo2 } from "lucide-react";
import { useState, useTransition } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import {
  archiveJobAction,
  markDeliveredAction,
  restoreJobAction,
  setDeliveryMethodAction,
  setDeliveryStatusAction,
} from "../actions";
import { DELIVERY_METHODS, deliveryMethodName, type DeliveryMethod } from "../labels";

const icon = "size-5";

/** The method is saved as soon as it is chosen: there is nothing else to fill in. */
export function DeliveryMethodSelect({
  jobId,
  method,
}: {
  jobId: string;
  method: DeliveryMethod | null;
}) {
  const toast = useToast();
  const [chosen, setChosen] = useState<string>(method ?? "");
  const [pending, startTransition] = useTransition();

  function choose(value: string) {
    if (value === "" || value === chosen) return;
    const before = chosen;
    setChosen(value);
    startTransition(async () => {
      const result = await setDeliveryMethodAction(jobId, value);
      if (result.status === "error") {
        setChosen(before);
        toast.error(result.message ?? "");
        return;
      }
      toast.success(t("delivery.method.saved"));
    });
  }

  return (
    <Select
      label={t("delivery.method.label")}
      value={chosen}
      placeholder={t("delivery.method.choose")}
      onChange={(event) => choose(event.target.value)}
      disabled={pending}
      wrapperClassName="sm:max-w-sm"
    >
      {DELIVERY_METHODS.map((choice) => (
        <option key={choice} value={choice}>
          {deliveryMethodName(choice)}
        </option>
      ))}
    </Select>
  );
}

/** "Spremno za preuzimanje", "Poslano na dostavu", or back to "Gotovo u laboratoriju". */
export function DeliveryStepButton({
  jobId,
  to,
}: {
  jobId: string;
  to: "completed" | "ready_for_collection" | "out_for_delivery";
}) {
  const label =
    to === "completed"
      ? t("delivery.backToCompleted")
      : to === "ready_for_collection"
        ? t("delivery.markReady")
        : t("delivery.markOut");
  return (
    <ActionButton
      action={setDeliveryStatusAction.bind(null, jobId, to)}
      successMessage={t("delivery.status.saved")}
      variant={to === "completed" ? "ghost" : "secondary"}
      icon={
        to === "completed" ? (
          <Undo2 aria-hidden="true" className={icon} />
        ) : (
          <Truck aria-hidden="true" className={icon} />
        )
      }
    >
      {label}
    </ActionButton>
  );
}

/** SRS 13.2. Asks first: the delivery is recorded with the time and the owner's name. */
export function MarkDeliveredButton({
  jobId,
  number,
  method,
}: {
  jobId: string;
  number: string;
  method: DeliveryMethod;
}) {
  return (
    <ActionButton
      action={markDeliveredAction.bind(null, jobId)}
      successMessage={t("delivery.delivered")}
      variant="primary"
      icon={<PackageCheck aria-hidden="true" className={icon} />}
      confirm={{
        title: t("delivery.confirm.title", { number }),
        description: t("delivery.confirm.description", { method: deliveryMethodName(method) }),
        confirmLabel: t("delivery.confirm.button"),
      }}
    >
      {t("delivery.markDelivered")}
    </ActionButton>
  );
}

/** A delivery marked by mistake is taken back; the history keeps both entries. */
export function UndoDeliveryButton({ jobId, number }: { jobId: string; number: string }) {
  return (
    <ActionButton
      action={setDeliveryStatusAction.bind(null, jobId, "completed")}
      successMessage={t("delivery.undo.done")}
      variant="ghost"
      icon={<Undo2 aria-hidden="true" className={icon} />}
      confirm={{
        title: t("delivery.undo.title", { number }),
        description: t("delivery.undo.description"),
        confirmLabel: t("delivery.undo.confirm"),
        tone: "danger",
      }}
    >
      {t("delivery.undo.button")}
    </ActionButton>
  );
}

/** No question first: a job comes back from the archive with one press. */
export function ArchiveJobButton({ jobId }: { jobId: string }) {
  return (
    <ActionButton
      action={archiveJobAction.bind(null, jobId)}
      successMessage={t("delivery.archive.done")}
      icon={<Archive aria-hidden="true" className={icon} />}
    >
      {t("delivery.archive.button")}
    </ActionButton>
  );
}

export function RestoreJobButton({ jobId }: { jobId: string }) {
  return (
    <ActionButton
      action={restoreJobAction.bind(null, jobId)}
      successMessage={t("delivery.archive.restored")}
      variant="primary"
      icon={<ArchiveRestore aria-hidden="true" className={icon} />}
    >
      {t("delivery.archive.restore")}
    </ActionButton>
  );
}
