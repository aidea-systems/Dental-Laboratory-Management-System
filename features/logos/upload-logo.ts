import { createFileTransfer } from "@/features/files/send-file";
import { t } from "@/lib/i18n";
import { finishLogoAction, startLogoAction } from "./actions";
import { prepareLogo } from "./prepare";
import { LOGO_SOURCE_MAX_MB } from "./rules";

// Puts a new logo in place, from the browser, in the three steps of every file
// (BUILD_PHASES 4.7): the server records what is about to arrive, the bytes go straight
// to Storage, the server confirms. Until the last step the old logo stays the logo.

export type LogoUploadResult = { ok: true; message: string } | { ok: false; message: string };

export async function uploadLogo(chosen: File): Promise<LogoUploadResult> {
  const prepared = await prepareLogo(chosen);
  if (!prepared.ok) {
    if (prepared.problem === "type") return { ok: false, message: t("logos.errors.type") };
    if (prepared.problem === "tooLarge") {
      return { ok: false, message: t("logos.errors.tooLarge", { max: LOGO_SOURCE_MAX_MB }) };
    }
    return { ok: false, message: t("logos.errors.unreadable") };
  }

  const started = await startLogoAction(prepared.file.size);
  if (started.status !== "success" || !started.data) {
    return { ok: false, message: started.message ?? t("logos.errors.failed") };
  }
  const { logoId, bucket, path } = started.data;
  await createFileTransfer(prepared.file, { bucket, path }, () => {}).run();
  // Asked whatever the transfer said: the last answer of Storage can be lost although
  // every byte arrived, and then this succeeds.
  const finished = await finishLogoAction(logoId);
  if (finished.status === "success") {
    return { ok: true, message: finished.message ?? t("logos.saved") };
  }
  return { ok: false, message: t("logos.errors.failed") };
}
