import type { Metadata } from "next";
import { CatalogueTabs } from "@/components/layout/owner-sections";
import { WorkTypesManager } from "@/features/work-types/components/work-types-manager";
import { listWorkTypes } from "@/features/work-types/queries";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("workTypes.title") };

export default async function WorkTypesPage() {
  await requireRole("owner");
  const workTypes = await listWorkTypes();

  return (
    <>
      <CatalogueTabs current="/vlasnik/vrste-radova" />
      <WorkTypesManager workTypes={workTypes} />
    </>
  );
}
