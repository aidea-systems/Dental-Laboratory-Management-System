import { t } from "@/lib/i18n";

// The e-mail that carries invoices: one fixed Croatian text with the invoices' numbers,
// the owner's own note under it when there is one, and who sends it (the owner,
// 2026-12-30). No amount, no patient and no job is ever part of it: the PDFs say the rest.

export interface InvoiceEmailText {
  subject: string;
  text: string;
}

export function invoiceEmailText(message: {
  /** The numbers of the invoices, in the order they are attached. */
  numbers: string[];
  /** What the owner added, or nothing. */
  note: string | null;
  /** The laboratory as it signs its invoices, or the application's name. */
  sender: string;
}): InvoiceEmailText {
  const [first = ""] = message.numbers;
  const many = message.numbers.length > 1;
  const numbers = message.numbers.join(", ");
  const note = message.note?.trim() ?? "";

  const paragraphs = [
    t("invoices.email.mail.greeting"),
    many
      ? t("invoices.email.mail.bodyMany", { numbers })
      : t("invoices.email.mail.bodyOne", { number: first }),
    ...(note === "" ? [] : [note]),
    `${t("invoices.email.mail.closing")}\n${message.sender}`,
  ];

  return {
    subject: many
      ? t("invoices.email.mail.subjectMany", { numbers })
      : t("invoices.email.mail.subjectOne", { number: first }),
    text: paragraphs.join("\n\n"),
  };
}
