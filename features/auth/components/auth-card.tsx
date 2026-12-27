import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { t } from "@/lib/i18n";

/** The frame every signed-out page shares: the laboratory's name, a title, the content. */
export function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="w-full max-w-sm">
      <p className="mb-4 text-center text-sm font-medium text-slate-600">{t("app.name")}</p>
      <Card className="p-6">
        <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
        {subtitle ? <p className="mt-1 text-slate-600">{subtitle}</p> : null}
        <div className="mt-6">{children}</div>
      </Card>
      {footer ? (
        <div className="mt-4 flex flex-col items-center gap-3 text-center">{footer}</div>
      ) : null}
    </div>
  );
}

export const authLinkClasses =
  "inline-flex min-h-12 items-center rounded-lg px-2 text-base font-medium text-brand-800 underline-offset-4 hover:underline";
