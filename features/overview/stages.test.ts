import { describe, expect, it } from "vitest";
import { groupByStage } from "./stages";

const job = (id: string, stageKey: string, name: string | null, sequence: number | null) => ({
  id,
  stageKey,
  currentStageName: name,
  stageSequence: sequence,
});

describe("groupByStage", () => {
  it("puts jobs whose stage has the same key in one column (D22)", () => {
    const columns = groupByStage(
      [
        job("a", "glazura", "Glazura", 4),
        job("b", "glazura", "  GLAZURA ", 5),
        job("c", "glazura", "Glazura", 4),
        job("d", "modelacija", "Modelacija", 1),
      ],
      "Bez faze",
    );
    expect(columns.map((column) => column.key)).toEqual(["modelacija", "glazura"]);
    expect(columns[1]?.jobs.map((entry) => entry.id)).toEqual(["a", "b", "c"]);
  });

  it("names a column with the spelling most of its jobs use", () => {
    const columns = groupByStage(
      [
        job("a", "nanosenje keramike", "nanošenje   keramike", 2),
        job("b", "nanosenje keramike", "Nanošenje keramike", 2),
        job("c", "nanosenje keramike", "Nanošenje keramike", 2),
      ],
      "Bez faze",
    );
    expect(columns[0]?.name).toBe("Nanošenje keramike");
  });

  it("orders columns as production goes, earlier stages first", () => {
    const columns = groupByStage(
      [
        job("a", "zavrsna obrada", "Završna obrada", 6),
        job("b", "skeniranje", "Skeniranje", 1),
        job("c", "glodanje", "Glodanje", 3),
        job("d", "glodanje", "Glodanje", 2),
      ],
      "Bez faze",
    );
    expect(columns.map((column) => column.name)).toEqual([
      "Skeniranje",
      "Glodanje",
      "Završna obrada",
    ]);
  });

  it("puts jobs with no active stage last, under the given name", () => {
    const columns = groupByStage(
      [job("a", "", null, null), job("b", "glazura", "Glazura", 9)],
      "Bez faze",
    );
    expect(columns.map((column) => column.name)).toEqual(["Glazura", "Bez faze"]);
    expect(columns[1]?.key).toBe("");
  });

  it("gives no columns for no jobs", () => {
    expect(groupByStage([], "Bez faze")).toEqual([]);
  });
});
