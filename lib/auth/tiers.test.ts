import { describe, expect, it } from "vitest";
import { isFullTierPath, LOCKED_PATH, toLaboratoryTier } from "./tiers";

describe("the tier of a laboratory", () => {
  it("is one of the two the database knows", () => {
    expect(toLaboratoryTier("free")).toBe("free");
    expect(toLaboratoryTier("full")).toBe("full");
    expect(toLaboratoryTier("gold")).toBeNull();
    expect(toLaboratoryTier(null)).toBeNull();
    expect(toLaboratoryTier(undefined)).toBeNull();
  });
});

describe("the areas of the full tier", () => {
  it("hold the pages of employees, stages, materials and money", () => {
    for (const href of [
      "/vlasnik/financije",
      "/vlasnik/financije/rezultat",
      "/vlasnik/racuni",
      "/vlasnik/racuni/novi",
      "/vlasnik/materijali",
      "/vlasnik/predlosci",
      "/vlasnik/zaposlenici",
      "/vlasnik/korisnici",
      "/vlasnik/postavke/racun",
      "/vlasnik/poslovi/faze",
    ]) {
      expect(isFullTierPath(href), href).toBe(true);
    }
  });

  it("leave what a free laboratory works with open", () => {
    for (const href of [
      "/vlasnik",
      "/vlasnik/poslovi",
      "/vlasnik/poslovi/novi",
      "/vlasnik/poslovi/statusi",
      "/vlasnik/poslovi/kalendar",
      "/vlasnik/ordinacije",
      "/vlasnik/vrste-radova",
      "/vlasnik/poruke",
      "/vlasnik/postavke",
      "/vlasnik/postavke/izvoz",
      "/vlasnik/profil",
      LOCKED_PATH,
    ]) {
      expect(isFullTierPath(href), href).toBe(false);
    }
  });

  it("an address that only begins like an area is not in it", () => {
    expect(isFullTierPath("/vlasnik/racuni-stari")).toBe(false);
    expect(isFullTierPath("/vlasnik/financijeX")).toBe(false);
  });
});
