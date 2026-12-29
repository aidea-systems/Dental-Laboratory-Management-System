"use client";

import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { t } from "@/lib/i18n";
import { setClinicInvoiceSharingAction } from "../actions";

/**
 * Whether the dentists of a clinic see the invoices issued to it (BUILD_PHASES Phase 12:
 * "dentist access to invoices if enabled"). Off until the owner switches it on.
 */
export function InvoiceSharing({ clinicId, shared }: { clinicId: string; shared: boolean }) {
  return (
    <Card role="region" aria-label={t("invoices.sharing.title")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>{t("invoices.sharing.title")}</CardTitle>
        <Badge tone={shared ? "success" : "neutral"}>
          {t(shared ? "invoices.sharing.isOn" : "invoices.sharing.isOff")}
        </Badge>
      </div>
      <CardDescription className="mt-1 mb-4">{t("invoices.sharing.hint")}</CardDescription>
      <ActionButton
        // Each of the two is a button of its own: one must not turn into the other
        // under the finger.
        key={shared ? "off" : "on"}
        action={setClinicInvoiceSharingAction.bind(null, clinicId, !shared)}
        onSuccess={() => undefined}
        successMessage={t(shared ? "invoices.sharing.off" : "invoices.sharing.on")}
      >
        {t(shared ? "invoices.sharing.turnOff" : "invoices.sharing.turnOn")}
      </ActionButton>
    </Card>
  );
}
