import { MonitorPlay } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { demoAddress } from "../enabled";

/**
 * The button "Demo" of a partner laboratory (the owner, 2026-12-30). Nothing at all where
 * no address of a demo is set (DEMO_URL): a button that leads nowhere is never shown.
 * Another site opens in a new tab, so the laboratory's own session stays where it is.
 */
export function DemoLink() {
  const address = demoAddress();
  if (!address) return null;
  return (
    <a
      href={address.href}
      {...(address.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={buttonClasses({ variant: "secondary" })}
    >
      <MonitorPlay aria-hidden="true" className="size-5 shrink-0" />
      {t("demoViewer.button")}
      <span className="sr-only">{t("demoViewer.buttonHint")}</span>
    </a>
  );
}
