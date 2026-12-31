import { expect, it } from "vitest";
import { findBundle } from "./bundle-search";
it("keeps reversal and denial visible while preferring matching roles", () => {
  const pages = [
    "The boyfriend hit his girlfriend over the child.",
    "The girlfriend denied hitting her boyfriend over their son.",
    "The girlfriend struck her boyfriend during their daughter's handover.",
  ];
  const { hits } = findBundle(pages, "a gf hitting her bf about their child", false, 0, true);
  expect(hits[0]?.page).not.toBe(1);
  expect(hits.find((h) => h.page === 1)?.cue).toContain("Reversed roles");
  expect(hits.find((h) => h.page === 2)?.cue).toContain("negation");
  expect(hits.find((h) => h.page === 3)?.terms).toContain("daughter");
});
it("places the excerpt around nearby concepts rather than a repeated header", () => {
  const padding = "background ".repeat(90);
  const pages = [
    "car " + padding + "invoice",
    "vehicle " + padding + "the automobile invoice was paid",
  ];
  const r = findBundle(pages, "car invoice", false, 0, true);
  expect(r.hits.map((h) => h.matches)).toEqual([2, 1]);
  expect(r.hits[0]?.quote).toContain("automobile invoice");
});
it("retains literal results, exact mode and whole identifiers", () => {
  const pages = ["Vehicle AX8000", "Car AX800", "vehicle AX800"];
  expect(findBundle(pages, "car", false, 0).count).toBe(1);
  expect(findBundle(pages, "car", true, 0, true).count).toBe(1);
  expect(findBundle(pages, "AX800", false, 0, true).count).toBe(2);
  expect(findBundle(pages, "I need a file", false, 0, true).count).toBe(0);
});
it("preserves physical page positions and stable pagination", () => {
  const pages = Array<string>(8000).fill("invoice");
  pages[3] = "";
  pages[7999] = "The bill was paid";
  const first = findBundle(pages, "invoice payment", false, 0, true);
  expect(first.hits[0]?.page).toBe(8000);
  expect(first.count).toBe(7999);
  expect(findBundle(pages, "invoice payment", false, 20, true).hits[0]?.page).toBe(21);
});
