"use client";

import { LogOut } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { clearAllDrafts } from "@/features/inquiries/draft";
import { t } from "@/lib/i18n";

/**
 * A plain form post, not a client-side navigation: the browser loads the login page from
 * scratch, so nothing the previous user had on screen survives in memory.
 *
 * One thing is kept outside memory: the draft of an inquiry a dentist has started, in the
 * browser's own storage. It can hold a patient's name, so logging out removes it too.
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
      onSubmit={() => clearAllDrafts(window.localStorage)}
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
