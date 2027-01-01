import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import {
  emailField,
  isIsoDate,
  isValidOib,
  optionalDateField,
  optionalEmailField,
  optionalOibField,
  optionalText,
  passwordField,
  PASSWORD_MIN_LENGTH,
  phoneField,
  requiredText,
  text,
} from "./fields";

// Invented numbers that happen to pass the check digit; they belong to nobody we know of.
const VALID_OIBS = ["12345678903", "00000000001", "00000000010"];

describe("isValidOib", () => {
  it("accepts numbers whose check digit is right", () => {
    for (const oib of VALID_OIBS) expect(isValidOib(oib), oib).toBe(true);
  });

  it("refuses any single mistyped digit", () => {
    for (const oib of VALID_OIBS) {
      for (let position = 0; position < 11; position += 1) {
        for (let digit = 0; digit <= 9; digit += 1) {
          if (String(digit) === oib[position]) continue;
          const mistyped = oib.slice(0, position) + digit + oib.slice(position + 1);
          expect(isValidOib(mistyped), mistyped).toBe(false);
        }
      }
    }
  });

  it("refuses anything that is not exactly eleven digits", () => {
    for (const value of [
      "",
      "1234567890",
      "123456789033",
      "1234567890a",
      " 12345678903",
      "12345678903 ",
    ]) {
      expect(isValidOib(value), JSON.stringify(value)).toBe(false);
    }
  });
});

describe("field rules", () => {
  it("required text is trimmed and may not be empty or too long", () => {
    const field = requiredText(5);
    expect(field.parse("  ab  ")).toBe("ab");
    expect(field.safeParse("   ").error?.issues[0]?.message).toBe(t("validation.required"));
    expect(field.safeParse("abcdef").error?.issues[0]?.message).toBe(t("validation.tooLong"));
    expect(field.safeParse(undefined).error?.issues[0]?.message).toBe(t("validation.required"));
  });

  it("optional text stores an empty field as null", () => {
    expect(optionalText(10).parse("   ")).toBeNull();
    expect(optionalText(10).parse(" a ")).toBe("a");
  });

  it("an e-mail address is trimmed and lower-cased", () => {
    expect(emailField.parse("  Ana.Anic@Lab.Test ")).toBe("ana.anic@lab.test");
    for (const value of ["", "ana", "ana@", "ana@lab", "a b@lab.test", "ana@@lab.test"]) {
      expect(emailField.safeParse(value).success, value).toBe(false);
    }
    expect(optionalEmailField.parse("")).toBeNull();
    expect(optionalEmailField.parse("Ana@Lab.Test")).toBe("ana@lab.test");
    expect(optionalEmailField.safeParse("ana").success).toBe(false);
  });

  it("a phone number is optional, and letters are refused", () => {
    expect(phoneField.parse("")).toBeNull();
    expect(phoneField.parse(" +385 91 234 5678 ")).toBe("+385 91 234 5678");
    expect(phoneField.parse("(01) 234-5678")).toBe("(01) 234-5678");
    expect(phoneField.safeParse("nazovi me").error?.issues[0]?.message).toBe(t("validation.phone"));
    expect(phoneField.safeParse("123").success).toBe(false);
  });

  it("a password has a minimum length and the limit Supabase Auth can store", () => {
    expect(passwordField.safeParse("a".repeat(PASSWORD_MIN_LENGTH - 1)).success).toBe(false);
    expect(passwordField.safeParse("a".repeat(PASSWORD_MIN_LENGTH)).success).toBe(true);
    expect(passwordField.safeParse("a".repeat(72)).success).toBe(true);
    expect(passwordField.safeParse("a".repeat(73)).success).toBe(false);
    // Not trimmed: a space is a legitimate part of a password.
    expect(passwordField.parse("  lozinka s razmakom ")).toBe("  lozinka s razmakom ");
  });

  it("an OIB may be typed with spaces, is optional, and is checked", () => {
    expect(optionalOibField.parse("")).toBeNull();
    // Eleven digits with a wrong check digit are not told "an OIB has eleven digits".
    expect(optionalOibField.safeParse("1234567890").error?.issues[0]?.message).toBe(
      t("validation.oibLength", { count: 10 }),
    );
    expect(optionalOibField.safeParse("1234567890A").error?.issues[0]?.message).toBe(
      t("validation.oibDigits"),
    );
    expect(optionalOibField.parse(" 123 456 789 03 ")).toBe("12345678903");
    expect(optionalOibField.safeParse("12345678901").error?.issues[0]?.message).toBe(
      t("validation.oib"),
    );
  });

  it("reads a form field as text and treats a file or a missing field as empty", () => {
    const form = new FormData();
    form.set("name", "Ana");
    form.set("file", new File(["x"], "x.txt"));
    expect(text(form, "name")).toBe("Ana");
    expect(text(form, "file")).toBe("");
    expect(text(form, "missing")).toBe("");
    // The line breaks of a larger text arrive from a browser as CR and LF.
    form.set("note", "Prvi red\r\nDrugi red\rTreći red\nČetvrti");
    expect(text(form, "note")).toBe("Prvi red\nDrugi red\nTreći red\nČetvrti");
  });
});

describe("dates", () => {
  it("accepts a day that exists, written the way the database stores it", () => {
    for (const value of ["2026-12-27", "2028-02-29", "2027-01-01"]) {
      expect(isIsoDate(value), value).toBe(true);
    }
  });

  it("refuses days that do not exist and every other way of writing a date", () => {
    for (const value of [
      "2027-02-29",
      "2027-02-30",
      "2027-13-01",
      "2027-00-10",
      "27.12.2026.",
      "2026-12-27T10:00:00Z",
      "2026-1-5",
      "",
    ]) {
      expect(isIsoDate(value), value).toBe(false);
    }
  });

  it("an empty date field means no date", () => {
    expect(optionalDateField.parse("")).toBeNull();
    expect(optionalDateField.parse("  ")).toBeNull();
  });

  it("reads a date typed the Croatian way and gives the database form", () => {
    for (const typed of [
      "20.01.2027.",
      "20.01.2027",
      "20.1.2027.",
      " 20. 1. 2027. ",
      "2027-01-20",
    ]) {
      expect(optionalDateField.parse(typed), typed).toBe("2027-01-20");
    }
    expect(optionalDateField.parse("1.2.2027")).toBe("2027-02-01");
    expect(optionalDateField.parse("29.02.2028.")).toBe("2028-02-29");
  });

  it("explains a date it cannot read", () => {
    // The day does not exist, the order is the American one, the year is cut short, and so on.
    for (const typed of [
      "2027-02-30",
      "30.02.2027.",
      "12/31/2027",
      "01/02/2027",
      "20.01.27.",
      "sutra",
      "20.01.",
    ]) {
      const result = optionalDateField.safeParse(typed);
      expect(result.success, typed).toBe(false);
      expect(result.error?.issues[0]?.message, typed).toBe(t("validation.date.invalid"));
    }
  });
});
