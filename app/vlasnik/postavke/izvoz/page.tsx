import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { ExportScreen } from "@/features/export/components/export-screen";
import { begin, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: t("exports.title") };

/** The clinics by name, for the list in which the owner chooses whose jobs to export. */
async function clinicNames() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("clinics").select("id, name").order("name");
  if (error) throw new Error("Could not load the clinics");
  return data;
}

// The owner's exports (BUILD_PHASES Phase 10, SRS 23.2). Nothing is read until a button
// is pressed: the page itself holds no record and no amount.
export default async function ExportPage() {
  const reading = begin(() => clinicNames());
  await requireRole("owner");
  const clinics = await reading;

  return (
    <>
      <BackLink href="/vlasnik/postavke">{t("exports.back")}</BackLink>
      <PageHeader title={t("exports.title")} />
      <div className="mb-6 flex max-w-3xl flex-col gap-3">
        <p className="text-slate-700">{t("exports.intro")}</p>
        <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-amber-950">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <span>{t("exports.careful")}</span>
        </p>
      </div>
      <ExportScreen clinics={clinics} />
    </>
  );
}
