import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import {
  kindLabel,
  kindRows,
  kindsOf,
  kindsParam,
  MAX_JOB_KINDS,
  parseJobKinds,
  readKindRows,
  workLabel,
  writeKindRows,
} from "./job-kinds";

// Invented ids.
const IMPLANT = "11111111-1111-4111-8111-111111111111";
const CROWN = "22222222-2222-4222-8222-222222222222";

const field = (rows: { workTypeId: string; quantity: string }[]) => JSON.stringify(rows);

describe("the rows a form starts with", () => {
  it("are the job's own kinds, or one row with nothing chosen", () => {
    expect(kindRows([{ workTypeId: CROWN, quantity: 3 }])).toEqual([
      { workTypeId: CROWN, quantity: "3" },
    ]);
    expect(kindRows(null)).toEqual([{ workTypeId: "", quantity: "1" }]);
    expect(kindRows([])).toEqual([{ workTypeId: "", quantity: "1" }]);
  });

  it("have the one kind there is already chosen", () => {
    expect(kindRows(null, IMPLANT)).toEqual([{ workTypeId: IMPLANT, quantity: "1" }]);
  });
});

describe("the text a draft keeps", () => {
  it("is nothing while nothing was touched, so an untouched draft is an empty one", () => {
    expect(writeKindRows(kindRows(null))).toBe("");
    expect(writeKindRows([])).toBe("");
  });

  it("comes back as it was written", () => {
    const rows = [
      { workTypeId: IMPLANT, quantity: "1" },
      { workTypeId: "", quantity: "dva" },
    ];
    expect(readKindRows(writeKindRows(rows))).toEqual(rows);
  });

  it("is read as no rows when it is not a list, and never as more rows than a job can have", () => {
    for (const raw of [null, undefined, "", "x", "{}", "[]", '"a"']) {
      expect(readKindRows(raw)).toBeNull();
    }
    const many = Array.from({ length: MAX_JOB_KINDS + 5 }, () => ({
      workTypeId: CROWN,
      quantity: "1",
    }));
    expect(readKindRows(JSON.stringify(many))).toHaveLength(MAX_JOB_KINDS);
    // Whatever is not text is not kept as it came.
    expect(readKindRows('[{"workTypeId": 5, "quantity": 2}, null]')).toEqual([
      { workTypeId: "", quantity: "1" },
      { workTypeId: "", quantity: "1" },
    ]);
  });
});

describe("parseJobKinds", () => {
  it("gives the kinds in the order they were chosen, with whole quantities", () => {
    expect(
      parseJobKinds(
        field([
          { workTypeId: IMPLANT, quantity: " 2 " },
          { workTypeId: CROWN, quantity: "999" },
        ]),
      ),
    ).toEqual({
      ok: true,
      kinds: [
        { workTypeId: IMPLANT, quantity: 2 },
        { workTypeId: CROWN, quantity: 999 },
      ],
    });
  });

  it("takes a row with nothing chosen for no row, and a job without any kind for an error", () => {
    expect(
      parseJobKinds(
        field([
          { workTypeId: "", quantity: "1" },
          { workTypeId: CROWN, quantity: "1" },
        ]),
      ),
    ).toEqual({ ok: true, kinds: [{ workTypeId: CROWN, quantity: 1 }] });

    for (const raw of ["", "[]", field([{ workTypeId: "", quantity: "4" }])]) {
      expect(parseJobKinds(raw)).toEqual({ ok: false, message: t("jobs.kinds.required") });
    }
    expect(parseJobKinds(field([{ workTypeId: "krunica", quantity: "1" }]))).toEqual({
      ok: false,
      message: t("jobs.kinds.required"),
    });
  });

  it("refuses a kind chosen twice and says to raise its quantity", () => {
    expect(
      parseJobKinds(
        field([
          { workTypeId: CROWN, quantity: "1" },
          { workTypeId: CROWN, quantity: "1" },
        ]),
      ),
    ).toEqual({ ok: false, message: t("jobs.kinds.twice") });
  });

  it("refuses a quantity that is not a whole number from 1 to 999", () => {
    for (const quantity of ["0", "1000", "2,5", "2.5", "-1", "", "tri"]) {
      expect(parseJobKinds(field([{ workTypeId: CROWN, quantity }]))).toEqual({
        ok: false,
        message: t("jobs.kinds.quantityInvalid"),
      });
    }
  });
});

describe("what is sent and what is shown", () => {
  it("sends the database its own names", () => {
    expect(kindsParam([{ workTypeId: CROWN, quantity: 3 }])).toEqual([
      { work_type_id: CROWN, quantity: 3 },
    ]);
  });

  it("says a quantity only when it is more than one", () => {
    expect(kindLabel({ name: "Keramička krunica", quantity: 1 })).toBe("Keramička krunica");
    expect(kindLabel({ name: "Keramička krunica", quantity: 3 })).toBe("Keramička krunica × 3");
    expect(
      workLabel([
        { name: "Implantat", quantity: 1 },
        { name: "Keramička krunica", quantity: 3 },
      ]),
    ).toBe("Implantat, Keramička krunica × 3");
  });

  it("reads a job's kinds in their order, whatever order the rows came in", () => {
    expect(
      kindsOf([
        { work_type_id: CROWN, position: 2, quantity: 3, work_type: { name: "Keramička krunica" } },
        { work_type_id: IMPLANT, position: 1, quantity: 1, work_type: { name: "Implantat" } },
      ]),
    ).toEqual([
      { workTypeId: IMPLANT, quantity: 1, name: "Implantat" },
      { workTypeId: CROWN, quantity: 3, name: "Keramička krunica" },
    ]);
    expect(kindsOf(null)).toEqual([]);
  });
});
