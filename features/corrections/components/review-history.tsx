import type { ReactNode } from "react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import { t } from "@/lib/i18n";
import type {
  CorrectionItem,
  CorrectionStatus,
  DecisionSource,
  ReviewItem,
  ReviewResult,
} from "../queries";

// "Odobrenja i korekcije" (SRS 9.4): every approval round and every correction request of
// a job, for the owner and for the clinic's dentists. Each entry says whose decision it
// was and, when the laboratory entered it for the dentist, how it arrived (D15). The
// owner's version also names who entered it and what the employees were told; a dentist's
// version says "upisao laboratorij" and has no instruction (D3, D5).

const RESULT_TONE: Record<ReviewResult, BadgeTone> = {
  pending: "info",
  approved: "success",
  correction_requested: "warning",
};

const STATUS_TONE: Record<CorrectionStatus, BadgeTone> = {
  open: "warning",
  returned: "success",
  declined: "neutral",
};

/** "dr. Ana Horvat · 27.12.2026. 10:15", with how it arrived when the laboratory entered it. */
function decisionLine(
  dentistName: string | null,
  time: string,
  source: DecisionSource | null,
  enteredByName: string | null,
): string {
  const name = dentistName ?? t("reviews.history.unknownDentist");
  const when = formatDateTime(time);
  if (!source || source === "portal") return t("reviews.history.byDentist", { name, time: when });
  const how = t(`reviews.source.${source}`);
  return enteredByName
    ? t("reviews.history.onBehalfOwner", { name, time: when, by: enteredByName, source: how })
    : t("reviews.history.onBehalf", { name, time: when, source: how });
}

type Entry = { at: string; key: string } & (
  { review: ReviewItem } | { correction: CorrectionItem }
);

function ReviewEntry({ review }: { review: ReviewItem }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-slate-900">
          {t("reviews.history.review", { round: review.round })}
        </p>
        <Badge tone={RESULT_TONE[review.result]}>
          {t(`reviews.history.result.${review.result}`)}
        </Badge>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {t("reviews.history.sent", { time: formatDateTime(review.requestedAt) })}
      </p>
      {review.note ? (
        <p className="mt-2 break-words whitespace-pre-line text-slate-900">{review.note}</p>
      ) : null}
      {review.decidedAt ? (
        <p className="mt-2 text-sm text-slate-700">
          {decisionLine(review.dentistName, review.decidedAt, review.source, review.enteredByName)}
        </p>
      ) : null}
    </>
  );
}

function CorrectionEntry({ correction }: { correction: CorrectionItem }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-slate-900">{t("corrections.item.title")}</p>
        <Badge tone={STATUS_TONE[correction.status]}>
          {t(`corrections.status.${correction.status}`)}
        </Badge>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {decisionLine(
          correction.dentistName,
          correction.createdAt,
          correction.source,
          correction.enteredByName,
        )}
      </p>
      <p className="mt-2 break-words whitespace-pre-line text-slate-900">
        {correction.description}
      </p>
      {correction.declineReason ? (
        <p className="mt-2 break-words whitespace-pre-line text-slate-800">
          {t("corrections.item.declineReason", { reason: correction.declineReason })}
        </p>
      ) : null}
      {correction.stageName ? (
        <p className="mt-2 text-slate-800">
          {t("corrections.item.stage", { stage: correction.stageName })}
        </p>
      ) : null}
      {correction.instruction ? (
        <p className="mt-1 break-words whitespace-pre-line text-slate-800">
          {t("corrections.item.instruction", { instruction: correction.instruction })}
        </p>
      ) : null}
    </>
  );
}

export function ReviewHistory({
  reviews,
  corrections,
  children,
}: {
  reviews: ReviewItem[];
  corrections: CorrectionItem[];
  /** What the reader can do from here: ask for a correction, or enter one for the dentist. */
  children?: ReactNode;
}) {
  const empty = reviews.length === 0 && corrections.length === 0;
  if (empty && !children) return null;

  const entries: Entry[] = [
    ...reviews.map((review) => ({ at: review.requestedAt, key: `r-${review.id}`, review })),
    ...corrections.map((correction) => ({
      at: correction.createdAt,
      key: `c-${correction.id}`,
      correction,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <Card>
      <CardTitle>{t("reviews.history.title")}</CardTitle>
      <CardDescription className="mt-1">{t("reviews.history.note")}</CardDescription>
      {empty ? (
        <p className="mt-4 text-slate-700">{t("reviews.history.empty")}</p>
      ) : (
        <ol aria-label={t("reviews.history.title")} className="mt-4 flex flex-col gap-3">
          {entries.map((entry) => (
            <li key={entry.key} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              {"review" in entry ? (
                <ReviewEntry review={entry.review} />
              ) : (
                <CorrectionEntry correction={entry.correction} />
              )}
            </li>
          ))}
        </ol>
      )}
      {children ? <div className="mt-4 flex flex-col gap-3">{children}</div> : null}
    </Card>
  );
}
