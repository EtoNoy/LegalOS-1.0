import { afterEach, expect, it, vi } from "vitest";
import { configuredGateway, takeGenerationSlot } from "./gateway.server";

afterEach(() => vi.unstubAllEnvs());

it("requires the explicitly configured provider and never silently falls back", () => {
  vi.stubEnv("LEGALOS_AI_PROVIDER", "openai");
  vi.stubEnv("OPENAI_API_KEY", "synthetic-openai-key");
  vi.stubEnv("LOVABLE_API_KEY", "synthetic-lovable-key");
  vi.stubEnv("LEGALOS_AI_APPROVED_MODEL", "reviewed-model");
  expect(configuredGateway()).toMatchObject({ id: "openai", model: "reviewed-model" });

  vi.stubEnv("OPENAI_API_KEY", "");
  expect(configuredGateway()).toBeNull();

  vi.stubEnv("OPENAI_API_KEY", "synthetic-openai-key");
  vi.stubEnv("LEGALOS_AI_APPROVED_MODEL", "");
  expect(configuredGateway()).toBeNull();

  vi.stubEnv("LEGALOS_AI_PROVIDER", "anthropic");
  vi.stubEnv("LEGALOS_AI_APPROVED_MODEL", "reviewed-model");
  expect(configuredGateway()).toBeNull();
});

it("limits each actor to ten generations per minute and releases expired windows", () => {
  const actor = crypto.randomUUID();
  const now = Date.now() + 1_000_000;
  for (let i = 0; i < 10; i++) takeGenerationSlot(actor, now + i);
  expect(() => takeGenerationSlot(actor, now + 11)).toThrow("Rate limited");
  expect(() => takeGenerationSlot(actor, now + 60_001)).not.toThrow();
});

it("bounds the number of actor buckets retained by one process", () => {
  const now = Date.now() + 2_000_000;
  for (let i = 0; i < 1000; i++) takeGenerationSlot("actor-" + i, now);
  expect(() => takeGenerationSlot("overflow-actor", now)).toThrow("Rate limited");
  // A later request prunes expired entries before admitting a new actor.
  expect(() => takeGenerationSlot("next-actor", now + 60_001)).not.toThrow();
});
it("requires explicit opt-in for structured local findings", () => {
  vi.stubEnv("LEGALOS_AI_PROVIDER", "loopback");
  vi.stubEnv("LEGALOS_CHAT_TOKEN", "x".repeat(32));
  vi.stubEnv("LEGALOS_AI_APPROVED_MODEL", "local");
  vi.stubEnv("LEGALOS_AI_STRUCTURED", "0");
  expect(configuredGateway()?.structured).toBe(false);
  vi.stubEnv("LEGALOS_AI_STRUCTURED", "1");
  expect(configuredGateway()?.structured).toBe(true);
});
