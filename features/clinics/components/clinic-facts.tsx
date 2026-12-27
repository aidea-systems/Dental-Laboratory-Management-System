import { EMPTY_VALUE } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { ClinicDetail } from "../queries";

/** Address, OIB and contact of a clinic. A missing value shows a dash, never a blank. */
export function ClinicFacts({
  clinic,
}: {
  clinic: Pick<ClinicDetail, "address" | "oib" | "email" | "phone">;
}) {
  const facts = [
    [t("clinics.address"), clinic.address],
    [t("clinics.oib"), clinic.oib],
    [t("common.email"), clinic.email],
    [t("common.phone"), clinic.phone],
  ] as const;

  return (
    <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-slate-600">{label}</dt>
          <dd className="break-words text-slate-900">{value ?? EMPTY_VALUE}</dd>
        </div>
      ))}
    </dl>
  );
}
