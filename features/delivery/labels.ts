import type { BadgeTone } from "@/components/ui/badge";
import { t } from "@/lib/i18n";
import type { Enums } from "@/lib/supabase/database.types";

// How a finished job leaves the laboratory (SRS 13): the method and where it stands.

export type DeliveryMethod = Enums<"delivery_method">;
export type DeliveryStatus = Enums<"delivery_status">;

/** In the order they are offered. */
export const DELIVERY_METHODS = [
  "collection",
  "owner_delivery",
  "courier",
] as const satisfies DeliveryMethod[];

const DELIVERY_STATUSES = [
  "waiting",
  "completed",
  "ready_for_collection",
  "out_for_delivery",
  "delivered",
] as const satisfies DeliveryStatus[];

export const DELIVERY_STATUS_TONE: Record<DeliveryStatus, BadgeTone> = {
  waiting: "neutral",
  completed: "info",
  ready_for_collection: "warning",
  out_for_delivery: "warning",
  delivered: "success",
};

export function isDeliveryMethod(value: unknown): value is DeliveryMethod {
  return DELIVERY_METHODS.some((method) => method === value);
}

export function isDeliveryStatus(value: unknown): value is DeliveryStatus {
  return DELIVERY_STATUSES.some((status) => status === value);
}

export function deliveryMethodName(method: DeliveryMethod | null): string {
  return method ? t(`delivery.method.${method}`) : t("delivery.method.none");
}

export function deliveryStatusName(status: DeliveryStatus): string {
  return t(`delivery.status.${status}`);
}

/**
 * The step before the delivery itself, which depends on the method: work the dentist
 * collects becomes "ready for collection", work that is brought or sent goes "out for
 * delivery". Null while no method is chosen.
 */
export function stepBeforeDelivery(
  method: DeliveryMethod | null,
): "ready_for_collection" | "out_for_delivery" | null {
  if (method === null) return null;
  return method === "collection" ? "ready_for_collection" : "out_for_delivery";
}
