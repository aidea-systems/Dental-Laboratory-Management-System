import { describe, expect, it } from "vitest";
import {
  DELIVERY_METHODS,
  DELIVERY_STATUS_TONE,
  deliveryMethodName,
  deliveryStatusName,
  isDeliveryMethod,
  isDeliveryStatus,
  stepBeforeDelivery,
} from "./labels";

describe("delivery labels", () => {
  it("names every method and status in Croatian", () => {
    expect(DELIVERY_METHODS.map(deliveryMethodName)).toEqual([
      "Doktor preuzima u laboratoriju",
      "Vlasnik dostavlja osobno",
      "Kurir",
    ]);
    const statuses = Object.keys(DELIVERY_STATUS_TONE).filter(isDeliveryStatus);
    expect(statuses).toHaveLength(5);
    expect(new Set(statuses.map(deliveryStatusName)).size).toBe(5);
    expect(deliveryStatusName("ready_for_collection")).toBe("Spremno za preuzimanje");
    expect(deliveryStatusName("delivered")).toBe("Isporučeno");
  });

  it("says so when no method is chosen", () => {
    expect(deliveryMethodName(null)).not.toBe("");
  });

  it("recognises only its own values", () => {
    expect(isDeliveryMethod("courier")).toBe(true);
    expect(isDeliveryMethod("post")).toBe(false);
    expect(isDeliveryMethod(null)).toBe(false);
    expect(isDeliveryStatus("out_for_delivery")).toBe(true);
    expect(isDeliveryStatus("done")).toBe(false);
  });

  it("knows the step before delivery for each method", () => {
    expect(stepBeforeDelivery(null)).toBeNull();
    expect(stepBeforeDelivery("collection")).toBe("ready_for_collection");
    expect(stepBeforeDelivery("owner_delivery")).toBe("out_for_delivery");
    expect(stepBeforeDelivery("courier")).toBe("out_for_delivery");
  });
});
