import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import type { ClinicKind } from "@/features/clinics/kind";
import { t, tk } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import type { InquiryMessage } from "../queries";

// What the laboratory and the clinic told each other about an inquiry: the laboratory's
// questions, the clinic's answers and, if it came to that, the reason of a rejection.
// Employees never see any of it; it is not part of the job's history.

/**
 * `viewer` decides how the laboratory is named: by the person's name to the owner, as
 * "Laboratorij" to a dentist (D5).
 */
export function InquiryMessages({
  messages,
  viewer,
  kind,
}: {
  messages: InquiryMessage[];
  viewer: "owner" | "dentist";
  /** Whose inquiry it is: a clinic's, or a partner laboratory's. */
  kind?: ClinicKind | null;
}) {
  if (messages.length === 0) return null;

  const author = (message: InquiryMessage) => {
    if (message.fromLaboratory && viewer === "dentist") return t("inquiries.messages.laboratory");
    return (
      message.authorName ??
      (message.fromLaboratory
        ? t("inquiries.messages.laboratory")
        : tk(kind, "inquiries.messages.clinic"))
    );
  };

  return (
    <Card>
      <CardTitle>{t("inquiries.messages.title")}</CardTitle>
      <CardDescription className="mt-1">{tk(kind, "inquiries.messages.note")}</CardDescription>
      <ol className="mt-4 flex flex-col gap-3">
        {messages.map((message) => (
          <li
            key={message.id}
            className={cn(
              "rounded-xl border p-3",
              message.kind === "rejection"
                ? "border-red-300 bg-red-50"
                : message.fromLaboratory
                  ? "border-amber-300 bg-amber-50"
                  : "border-slate-200 bg-slate-50",
            )}
          >
            <p className="font-semibold text-slate-900">
              {tk(kind, `inquiries.messages.kind.${message.kind}`)}
            </p>
            <p className="mt-1 break-words whitespace-pre-line text-slate-900">{message.body}</p>
            <p className="mt-1 text-sm text-slate-600">
              {`${author(message)} · ${formatDateTime(message.createdAt)}`}
            </p>
          </li>
        ))}
      </ol>
    </Card>
  );
}
