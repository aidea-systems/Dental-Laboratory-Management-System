"use client";

import { Download } from "lucide-react";
import { useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { t } from "@/lib/i18n";
import { askToInstall, installState, subscribeInstall, type InstallState } from "./install";

const HELP: Record<Exclude<InstallState, "unknown" | "can-install">, string> = {
  installed: t("pwa.install.installed"),
  ios: t("pwa.install.ios"),
  android: t("pwa.install.android"),
  other: t("pwa.install.elsewhere"),
};

/**
 * "Aplikacija na početnom zaslonu", on every profile page: a button where the browser
 * offers to install (Chrome on Android and on a computer), and otherwise the two steps to
 * take by hand. Safari on an iPhone never offers; there the steps are all there is.
 */
export function InstallCard() {
  const state = useSyncExternalStore<InstallState>(subscribeInstall, installState, () => "unknown");
  const [pending, startTransition] = useTransition();

  return (
    <Card>
      <CardTitle>{t("pwa.install.title")}</CardTitle>
      <CardDescription>{t("pwa.install.description")}</CardDescription>
      {state === "can-install" ? (
        <div className="mt-4">
          <Button
            variant="secondary"
            loading={pending}
            icon={<Download aria-hidden="true" className="size-5" />}
            onClick={() =>
              startTransition(async () => {
                await askToInstall();
              })
            }
          >
            {t("pwa.install.button")}
          </Button>
        </div>
      ) : state === "unknown" ? null : (
        <p className="mt-3 text-slate-800">{HELP[state]}</p>
      )}
    </Card>
  );
}
