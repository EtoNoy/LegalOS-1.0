import { expect, it } from "vitest";
import { quarantineResult, releaseNotice } from "./quarantine";

it("distinguishes quarantine from access failures and conflicts", () => {
  const pending = "Security scan pending. Check release again later.";
  const blocked = "Security scan blocked this file. Contact your administrator.";
  expect(quarantineResult({ code: "P0001", message: pending })).toBe("pending");
  expect(quarantineResult({ code: "P0001", message: blocked })).toBe("blocked");
  expect(quarantineResult({ code: "42501", message: pending })).toBeNull();
  expect(quarantineResult({ code: "P0001", message: "Import not cleared" })).toBeNull();
  expect(quarantineResult(null)).toBeNull();
  expect(releaseNotice("pending")).toContain("version history");
  expect(releaseNotice("blocked")).toContain("blocked");
  expect(releaseNotice(null)).toBeNull();
});
