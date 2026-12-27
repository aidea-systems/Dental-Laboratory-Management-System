import { Card } from "@/components/ui/card";
import { t } from "@/lib/i18n";

// Phase 0 placeholder. Phase 1 replaces it with the redirect to login or to the user's
// own home screen.
export default function HomePage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm py-8 text-center">
        <h1 className="text-2xl font-semibold text-slate-900">{t("app.name")}</h1>
        <p className="mt-2 text-slate-600">{t("home.inProgress")}</p>
      </Card>
    </main>
  );
}
