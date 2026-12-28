"use client";

import { LogOut } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { clearAllDrafts } from "@/features/inquiries/draft";
import { clearAllStageDrafts } from "@/features/production/draft";
import { t } from "@/lib/i18n";

/**
 * A plain form post, not a client-side navigation: the browser loads the login page from
 * scratch, so nothing the previous user had on screen survives in memory.
 *
 * Two things are kept outside memory, in the browser's own storage: the draft of an
 * inquiry a dentist has started, which can hold a patient's name, and the note an employee
 * has started for a stage. Logging out removes both.
 */
export function LogoutButton({
  variant = "secondary",
  fullWidth,
  size,
}: Pick<ButtonProps, "variant" | "fullWidth" | "size">) {
  return (
    <form
      action="/odjava"
      method="post"
      className={fullWidth ? "w-full" : undefined}
      onSubmit={() => {
        clearAllDrafts(window.localStorage);
        clearAllStageDrafts(window.localStorage);
      }}
    >
      <Button
        type="submit"
        variant={variant}
        size={size}
        fullWidth={fullWidth}
        icon={<LogOut aria-hidden="true" className="size-5" />}
      >
        {t("auth.logout")}
      </Button>
    </form>
  );
}
