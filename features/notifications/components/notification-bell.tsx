"use client";

import { Bell } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { t, tPlural } from "@/lib/i18n";

const REFRESH_EVERY_MS = 60_000;

/**
 * The bell in the header. The layout it lives in is rendered once and then kept while the
 * user moves between pages, so the number is refreshed here: on every page change, when the
 * window gets focus again, and once a minute while the page is visible.
 */
export function NotificationBell({ href, initialCount }: { href: Route; initialCount: number }) {
  const pathname = usePathname();
  const [count, setCount] = useState(initialCount);

  useEffect(() => {
    let cancelled = false;

    async function refreshCount() {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/obavijesti/broj", { cache: "no-store" });
        if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
          return;
        }
        const body: unknown = await response.json();
        const next = (body as { count?: unknown }).count;
        if (!cancelled && typeof next === "number") setCount(next);
      } catch {
        // No connection: keep showing the last known number.
      }
    }

    void refreshCount();
    const timer = window.setInterval(refreshCount, REFRESH_EVERY_MS);
    window.addEventListener("focus", refreshCount);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshCount);
    };
  }, [pathname]);

  const label =
    count > 0
      ? `${t("notifications.open")}: ${tPlural("notifications.unreadCount", count)}`
      : t("notifications.open");

  return (
    <Link
      href={href}
      aria-label={label}
      className="relative flex size-12 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100"
    >
      <Bell aria-hidden="true" className="size-6" />
      {count > 0 ? (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 flex min-w-5 items-center justify-center rounded-full bg-red-700 px-1 text-xs leading-5 font-semibold text-white"
        >
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
