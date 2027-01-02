import type { DeclarationSheet } from "./pdf/layout";
import type { DeclarationDocument } from "./schemas";

// What the form's fields are filled with (the owner, 2027-01-02).

interface Words {
  documentTitle: (number: string) => string;
  material: (name: string, lot: string) => string;
  /** A day as the interface writes it: `02.01.2027.`. */
  date: (day: string) => string;
}

/**
 * The sheet of a declaration. "Redni broj radnog naloga" is the number of the clinic's
 * purchase order, and the patient's name while there is no order. The patient is named
 * at the bottom. A job without a patient (a partner laboratory's) is known by its
 * number in both places: the form asks for "a name, an acronym or a numerical code".
 * The line "Mjesto, datum" holds the place and the day the owner confirmed ("Split,
 * 02.01.2027."), and the day alone where there is no place; the signature is by hand.
 */
export function declarationSheet(
  document: DeclarationDocument,
  number: number,
  words: Words,
): DeclarationSheet {
  const jobs = [...new Set(document.products.map((product) => product.jobNumber))].join(", ");
  const patient = document.patient ?? jobs;
  return {
    documentTitle: words.documentTitle(String(number)),
    number: String(number),
    orderer: document.orderer,
    workOrder: document.orderNumber ?? patient,
    laboratoryName: document.laboratoryName ?? "",
    laboratoryAddress: document.laboratoryAddress ?? "",
    patient,
    placeAndDate: [document.place, words.date(document.issuedOn)]
      .filter((part) => part !== null && part !== "")
      .join(", "),
    // One row per job of the invoice: the kind of work, and what it was made of.
    products: document.products.map((product) => ({
      name: product.name,
      materials: product.materials.map((material) => words.material(material.name, material.lot)),
    })),
  };
}
