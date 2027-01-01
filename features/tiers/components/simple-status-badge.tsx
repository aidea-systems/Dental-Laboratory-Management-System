import { Badge } from "@/components/ui/badge";
import { t } from "@/lib/i18n";
import type { SimpleStatus } from "../status";

const TONE = {
  accepted: "info",
  in_work: "warning",
  finished: "success",
  delivered: "success",
} as const;

/** One of the four statuses of a job at a free laboratory, in words. */
export function SimpleStatusBadge({ status }: { status: SimpleStatus }) {
  return <Badge tone={TONE[status]}>{t(`simpleWork.status.${status}`)}</Badge>;
}
