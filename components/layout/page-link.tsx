import { ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

/**
 * A card that leads to another page: how a page that is not in the bar at the bottom of
 * a phone is reached from the page it belongs with.
 */
export function PageLink({
  href,
  icon,
  title,
  description,
}: {
  href: Route;
  icon: ReactNode;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
    >
      <Card className="flex min-h-16 items-center gap-3 hover:border-brand-300">
        {icon}
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold text-slate-900">{title}</p>
          <p className="text-slate-700">{description}</p>
        </div>
        <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
      </Card>
    </Link>
  );
}
