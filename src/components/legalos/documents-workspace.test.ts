import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = readFileSync(
  resolve(process.cwd(), "src/components/legalos/documents-workspace.tsx"),
  "utf8",
);

describe("Document Centre hook ordering", () => {
  it("keeps the firm-onboarding return after every hook call", () => {
    const onboardingReturn = source.indexOf("if (!firm) return <FirmOnboarding />;");
    const hookCalls = Array.from(
      source.matchAll(/\buse(?:Effect|Memo|State|Query|Mutation|InfiniteQuery|Ref|Callback)\s*\(/g),
      (match) => match.index ?? -1,
    );

    expect(onboardingReturn).toBeGreaterThan(-1);
    expect(hookCalls.length).toBeGreaterThan(0);
    expect(onboardingReturn).toBeGreaterThan(Math.max(...hookCalls));
  });
});
