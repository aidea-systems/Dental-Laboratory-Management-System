import { describe, expect, it } from "vitest";
import { invoiceEmailText } from "./email-text";

describe("the e-mail that carries invoices", () => {
  it("names one invoice", () => {
    expect(
      invoiceEmailText({ numbers: ["12/2027"], note: null, sender: "Laboratorij Uzorak" }),
    ).toEqual({
      subject: "Račun 12/2027",
      text: "Poštovani,\n\nu privitku vam šaljemo račun 12/2027.\n\nLijep pozdrav,\nLaboratorij Uzorak",
    });
  });

  it("names several, in the order they are attached", () => {
    const mail = invoiceEmailText({
      numbers: ["12/2027", "13/2027", "R-7"],
      note: null,
      sender: "Laboratorij Uzorak",
    });
    expect(mail.subject).toBe("Računi: 12/2027, 13/2027, R-7");
    expect(mail.text).toContain("u privitku vam šaljemo račune: 12/2027, 13/2027, R-7.");
  });

  it("puts the owner's note under the fixed text, as it was typed", () => {
    const mail = invoiceEmailText({
      numbers: ["12/2027"],
      note: "  Računi za prosinac.\nHvala!  ",
      sender: "Laboratorij Uzorak",
    });
    expect(mail.text).toBe(
      "Poštovani,\n\nu privitku vam šaljemo račun 12/2027.\n\nRačuni za prosinac.\nHvala!\n\nLijep pozdrav,\nLaboratorij Uzorak",
    );
  });

  it("a note of nothing adds nothing", () => {
    const plain = invoiceEmailText({ numbers: ["1"], note: null, sender: "L" });
    expect(invoiceEmailText({ numbers: ["1"], note: "   ", sender: "L" })).toEqual(plain);
    expect(invoiceEmailText({ numbers: ["1"], note: "", sender: "L" })).toEqual(plain);
  });
});
