"use client";

import { Check, ChevronDown, UserRoundCog } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { clearAllDrafts } from "@/features/inquiries/draft";
import { clearAllStageDrafts } from "@/features/production/draft";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import { switchDemoAccountAction } from "../actions";
import { DEMO_SWITCH_ACCOUNTS, type DemoAccount } from "../accounts";

function roleLabel(account: DemoAccount): string {
  return t(`roles.${account.role}`);
}

/**
 * TEMPORARY (see ../accounts.ts). A menu of the demo accounts; choosing one signs this
 * browser in as that account and loads the application from scratch, as logging out does,
 * so nothing of the previous account stays in memory or in the browser's storage.
 */
export function DemoSwitcher({
  currentEmail,
  placement,
}: {
  currentEmail: string;
  placement: "header" | "card";
}) {
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  async function switchTo(email: string) {
    setSwitching(email);
    setError(null);
    const result = await switchDemoAccountAction(email);
    if (result.status === "success") {
      clearAllDrafts(window.localStorage);
      clearAllStageDrafts(window.localStorage);
      // A full page load on purpose, as logging out: nothing of the previous account may
      // stay in memory, which a client-side navigation would keep.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
      return;
    }
    setSwitching(null);
    setError(result.message ?? t("demoSwitch.failed"));
  }

  return (
    <div ref={root} className={cn("relative", placement === "card" && "w-full")}>
      <Button
        variant="secondary"
        fullWidth={placement === "card"}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        icon={<UserRoundCog aria-hidden="true" className="size-5" />}
      >
        {t("demoSwitch.button")}
        <span className="sr-only">{t("demoSwitch.buttonHint")}</span>
        <ChevronDown aria-hidden="true" className="size-4" />
      </Button>
      {open ? (
        <div
          id={panelId}
          className={cn(
            "absolute z-30 mt-2 flex max-h-[70dvh] flex-col overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-lg",
            placement === "header" ? "right-0 w-72" : "inset-x-0",
          )}
        >
          <p className="px-3 pt-2 pb-1 text-sm font-semibold text-slate-900">
            {t("demoSwitch.title")}
          </p>
          <p className="px-3 pb-2 text-xs text-slate-600">{t("demoSwitch.ownerNote")}</p>
          {error ? (
            <p role="alert" className="mx-3 mb-2 text-sm text-red-700">
              {error}
            </p>
          ) : null}
          <ul className="flex flex-col">
            {DEMO_SWITCH_ACCOUNTS.map((account) => {
              const current = account.email === currentEmail;
              return (
                <li key={account.email}>
                  <button
                    type="button"
                    disabled={current || switching !== null}
                    aria-current={current || undefined}
                    onClick={() => void switchTo(account.email)}
                    className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-slate-100 disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium text-slate-900">{account.name}</span>
                      <span className="truncate text-sm text-slate-600">{roleLabel(account)}</span>
                    </span>
                    {current ? (
                      <span className="flex shrink-0 items-center gap-1 text-sm text-slate-600">
                        <Check aria-hidden="true" className="size-4" />
                        {t("demoSwitch.current")}
                      </span>
                    ) : switching === account.email ? (
                      <span className="shrink-0 text-sm text-slate-600">
                        {t("demoSwitch.switching")}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
