import type { Metadata } from "next";
import { PhrasesManager } from "@/features/production/components/phrases-manager";
import { listPhrases } from "@/features/production/queries";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("production.phrases.title") };

// The owner's quick phrases for production notes (BUILD_PHASES Phase 5).
export default async function PhrasesPage() {
  const reading = begin(() => listPhrases());
  requireFullTier(await requireRole("owner"));
  const phrases = await reading;

  return <PhrasesManager phrases={phrases} />;
}
