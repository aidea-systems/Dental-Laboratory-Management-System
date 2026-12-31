"use client";

import { ActionButton } from "@/components/ui/action-button";
import type { ClinicKind } from "@/features/clinics/kind";
import { t, tk } from "@/lib/i18n";
import { endConnectionAction } from "../actions";
import type { ConnectionSide } from "../code";

/**
 * "Prekini suradnju", from either side. It asks first and says what stays: the jobs,
 * invoices and payments the two have together are not touched; only nothing new begins.
 */
export function EndConnectionButton({
  connectionId,
  name,
  side,
  kind,
}: {
  connectionId: string;
  /** The other side: the clinic for an owner, the laboratory for a doctor. */
  name: string;
  side: ConnectionSide;
  /** For an owner: whether the other side is a clinic or a partner laboratory. */
  kind?: ClinicKind | null;
}) {
  return (
    <ActionButton
      action={endConnectionAction.bind(null, connectionId)}
      successMessage={t("connections.end.done")}
      confirm={{
        title: t("connections.end.title", { name }),
        description:
          side === "owner"
            ? tk(kind, "connections.end.descriptionOwner")
            : t("connections.end.descriptionClinic"),
        confirmLabel: t("connections.end.button"),
        tone: "danger",
      }}
    >
      {t("connections.end.button")}
      <span className="sr-only">{`: ${name}`}</span>
    </ActionButton>
  );
}
