import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { MAX_WARNING_DAYS, warningDaysSchema } from "./schemas";

describe("warningDaysSchema", () => {
  it.each([
    ["0", 0],
    ["2", 2],
    [" 7 ", 7],
    [String(MAX_WARNING_DAYS), MAX_WARNING_DAYS],
  ])("accepts %j", (days, expected) => {
    expect(warningDaysSchema.parse({ days })).toEqual({ days: expected });
  });

  it.each(["", "-1", "2,5", "2.5", "dva", "31", "100", undefined])(
    "refuses %j with a Croatian sentence",
    (days) => {
      const result = warningDaysSchema.safeParse({ days });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(t("errors.warningDaysInvalid"));
    },
  );
});
