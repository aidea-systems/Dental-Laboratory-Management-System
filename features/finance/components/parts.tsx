"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import type { PaymentStatus } from "../schemas";

/** An amount as a person would type it into a field: `100,00`. Empty for "no amount". */
export function moneyInput(value: number | null): string {
  return value === null ? "" : value.toFixed(2).replace(".", ",");
}

type Tone = "plain" | "alarm" | "good";

const TONES: Record<Tone, string> = {
  plain: "border-slate-200 bg-white",
  alarm: "border-red-300 bg-red-50",
  good: "border-green-300 bg-green-50",
};

/** One figure of a financial section: what it is, and the amount or the count. */
export function Figure({
  label,
  value,
  tone = "plain",
}: {
  label: string;
  value: string;
  tone?: Tone;
}) {
  return (
    <div className={cn("rounded-2xl border p-4", TONES[tone])}>
      <dt className="text-sm text-slate-700">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold break-words text-slate-900">{value}</dd>
    </div>
  );
}

export function Figures({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">{children}</dl>;
}

const STATUS_TONES = { unpaid: "warning", partial: "info", paid: "success" } as const;

/** SRS 18.4: unpaid, partially paid, paid. Always with its word, never colour alone. */
export function PaymentStatusBadge({
  status,
  overdue,
}: {
  status: PaymentStatus;
  overdue: boolean;
}) {
  return (
    <>
      <Badge tone={STATUS_TONES[status]}>{t(`finance.status.${status}`)}</Badge>
      {overdue ? <Badge tone="danger">{t("finance.status.overdue")}</Badge> : null}
    </>
  );
}

/** The button that opens a closed section, or closes an open one. */
export function FiguresToggle({
  isOpen,
  pending,
  onOpen,
  onClose,
  showLabel = t("finance.show"),
}: {
  isOpen: boolean;
  pending: boolean;
  onOpen: () => void;
  onClose: () => void;
  showLabel?: string;
}) {
  return isOpen ? (
    <Button key="hide" variant="secondary" size="sm" onClick={onClose}>
      {t("finance.hide")}
    </Button>
  ) : (
    <Button key="show" variant="secondary" loading={pending} onClick={onOpen}>
      {showLabel}
    </Button>
  );
}

export function FiguresError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="mt-3 font-medium text-red-800">
      {message}
    </p>
  ) : null;
}
