import { ChevronLeft } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

/** The way back from a detail page to its list, above the page title. */
export function BackLink({ href, children }: { href: Route; children: string }) {
  return (
    <Link
      href={href}
      className="mb-2 inline-flex min-h-12 items-center gap-1 rounded-lg pr-2 font-medium text-brand-800 hover:underline"
    >
      <ChevronLeft aria-hidden="true" className="size-5" />
      {children}
    </Link>
  );
}
