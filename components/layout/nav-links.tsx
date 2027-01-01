"use client";

import { Lock } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

export interface NavItem {
  href: Route;
  label: string;
  icon: ReactNode;
  /** The home item is active only on its own address, not on everything below it. */
  exact?: boolean;
  /**
   * Where the item is listed. A phone's bar holds about five items, so the rest sit behind
   * one "Više" item there ("bottom"), while the column on a wide screen lists them all
   * ("side"). Left out: in both.
   */
  only?: "side" | "bottom";
  /**
   * Other addresses on which the item counts as the current one: "Više" and its pages, or
   * a list and the pages opened from it. A beginning of an address, not always a page.
   */
  covers?: string[];
  /**
   * A page of the full tier, for the owner of a free laboratory (the owner of the
   * platform, 2027-01-01: "same sidebar as paying laboratory but put a lock symbol on
   * it so they cannot press"): the item is drawn with a lock and is no link.
   */
  locked?: boolean;
}

function isUnder(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isActive(pathname: string, item: NavItem): boolean {
  const covered = (item.covers ?? []).some((href) => isUnder(pathname, href));
  if (item.exact) return pathname === item.href || covered;
  return isUnder(pathname, item.href) || covered;
}

/**
 * The same items in two shapes: a bar along the bottom on a phone (thumb reach, 56 px
 * targets) and a column on the left on a wide screen.
 */
export function NavLinks({
  items: allItems,
  variant,
}: {
  items: NavItem[];
  variant: "bottom" | "side";
}) {
  const pathname = usePathname();
  const items = allItems.filter((item) => !item.only || item.only === variant);

  // The item that was pressed is drawn as the current one at once, and not when the
  // server has answered: a person sees that the press worked. Only how it looks changes;
  // `aria-current` follows the address. Forgotten when the address changes.
  const [pressed, setPressed] = useState<{ href: string; on: string } | null>(null);
  if (pressed !== null && pressed.on !== pathname) setPressed(null);
  useEffect(() => {
    if (pressed === null) return;
    const timer = window.setTimeout(() => setPressed(null), 10_000);
    return () => window.clearTimeout(timer);
  }, [pressed]);
  const looksActive = (item: NavItem) =>
    pressed === null ? isActive(pathname, item) : item.href === pressed.href;
  const press = (item: NavItem) => (event: MouseEvent) => {
    const plain =
      event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (plain && item.href !== pathname) setPressed({ href: item.href, on: pathname });
  };

  if (variant === "bottom") {
    return (
      <ul className="flex items-stretch justify-around">
        {items.map((item) => {
          const active = looksActive(item);
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                onClick={press(item)}
                aria-current={isActive(pathname, item) ? "page" : undefined}
                data-active={active ? "true" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium",
                  active ? "text-brand-800" : "text-slate-600",
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-14 items-center justify-center rounded-full",
                    active && "bg-brand-100",
                  )}
                >
                  {item.icon}
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => {
        if (item.locked) {
          // Text, not a link and not a button: there is nothing to press. The lock is
          // said in words too, for whoever does not see it.
          return (
            <li key={item.href}>
              <span
                data-locked="true"
                className="flex min-h-12 cursor-not-allowed items-center gap-3 rounded-xl px-3 text-base font-medium text-slate-400"
              >
                {item.icon}
                <span className="min-w-0 flex-1">{item.label}</span>
                <Lock aria-hidden="true" className="size-4 shrink-0" />
                <span className="sr-only">{t("tier.lockedItem")}</span>
              </span>
            </li>
          );
        }
        const active = looksActive(item);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={press(item)}
              aria-current={isActive(pathname, item) ? "page" : undefined}
              data-active={active ? "true" : undefined}
              className={cn(
                "flex min-h-12 items-center gap-3 rounded-xl px-3 text-base font-medium",
                active ? "bg-brand-100 text-brand-900" : "text-slate-700 hover:bg-slate-100",
              )}
            >
              {item.icon}
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
