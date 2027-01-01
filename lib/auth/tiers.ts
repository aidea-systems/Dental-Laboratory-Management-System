import type { Route } from "next";

/**
 * The tier of a laboratory (the owner of the platform, 2027-01-01). `free` is a partner
 * laboratory: inquiries, jobs with one step, files, messages and a price typed on each
 * job. `full` is everything. The database decides what a free laboratory can write
 * (20270201100000_laboratory_tiers.sql); here the tier chooses what is shown: the items
 * of the paid parts are drawn locked, and their pages lead to the one that says why.
 */
export type LaboratoryTier = "free" | "full";

export function toLaboratoryTier(value: string | null | undefined): LaboratoryTier | null {
  return value === "free" || value === "full" ? value : null;
}

/** Where the owner of a free laboratory lands from a page of the full tier. */
export const LOCKED_PATH = "/vlasnik/paket" satisfies Route;

/**
 * The owner's areas that belong to the full tier, as folders under `app`. Every page
 * under one of them calls `requireFullTier` after its role check
 * (`lib/auth/guards.test.ts` compares the two), and an item of the menu that leads to
 * one is drawn locked for a free laboratory.
 */
export const FULL_TIER_AREAS = [
  "/vlasnik/brze-napomene",
  "/vlasnik/financije",
  "/vlasnik/korisnici",
  "/vlasnik/materijali",
  "/vlasnik/ordinacije/[id]/cjenik",
  "/vlasnik/ordinacije/[id]/financije",
  "/vlasnik/poslovi/faze",
  "/vlasnik/postavke/racun",
  "/vlasnik/predlosci",
  "/vlasnik/racuni",
  "/vlasnik/zaposlenici",
] as const;

/** Whether an address of the menu is in an area of the full tier. */
export function isFullTierPath(href: string): boolean {
  return FULL_TIER_AREAS.some((area) => href === area || href.startsWith(`${area}/`));
}
