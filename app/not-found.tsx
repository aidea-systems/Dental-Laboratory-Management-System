import { SearchX } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { t } from "@/lib/i18n";

export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <EmptyState
        icon={<SearchX />}
        title={t("errors.notFoundTitle")}
        description={t("errors.notFoundDescription")}
        action={
          <Link href="/" className={buttonClasses()}>
            {t("errors.goHome")}
          </Link>
        }
      />
    </main>
  );
}
