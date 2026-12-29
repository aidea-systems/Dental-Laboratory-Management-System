import type { Route } from "next";
import Link from "next/link";
import { cn } from "@/lib/utils/cn";

export interface SectionTab {
  href: Route;
  label: string;
}

/**
 * Pages that belong together under one item of the navigation ("Financije" and "Računi",
 * "Vrste radova" and "Predlošci"): a row of links above each of them. Links, not buttons:
 * every tab is a page with an address of its own.
 */
export function SectionTabs({
  label,
  tabs,
  current,
}: {
  /** What the row is, for screen readers. */
  label: string;
  tabs: SectionTab[];
  /** The address of the tab that is shown. */
  current: Route;
}) {
  return (
    <nav aria-label={label} className="mb-6">
      {/* `relative`: a row that scrolls sideways must hold whatever is positioned in it. */}
      <ul className="relative flex gap-1 overflow-x-auto rounded-xl bg-slate-200 p-1">
        {tabs.map((tab) => (
          <li key={tab.href} className="flex flex-1">
            <Link
              href={tab.href}
              aria-current={tab.href === current ? "page" : undefined}
              className={cn(
                "flex min-h-12 flex-1 items-center justify-center rounded-lg px-3 text-center font-medium",
                "whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2",
                "focus-visible:outline-brand-700",
                tab.href === current
                  ? "bg-white text-brand-900 shadow-sm"
                  : "text-slate-700 hover:text-slate-900",
              )}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
