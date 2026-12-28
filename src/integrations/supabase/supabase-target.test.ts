import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import {
  replaceGeneratedSupabaseConfig,
  validateSupabaseTarget,
} from "../../../../scripts/supabase-target";

function jwt(role: string): string {
  const payload = Buffer.from(JSON.stringify({ role })).toString("base64url");
  return "header." + payload + ".signature";
}

describe("Supabase build target validation", () => {
  it("accepts an HTTPS project with a publishable key", () => {
    expect(() =>
      validateSupabaseTarget({
        url: "https://legalos-staging.supabase.co",
        key: "sb_publishable_staging_test",
      }),
    ).not.toThrow();
  });

  it("accepts a legacy anon JWT but rejects service-role and secret keys", () => {
    expect(() =>
      validateSupabaseTarget({
        url: "https://legalos-staging.supabase.co",
        key: jwt("anon"),
      }),
    ).not.toThrow();
    expect(() =>
      validateSupabaseTarget({
        url: "https://legalos-staging.supabase.co",
        key: jwt("service_role"),
      }),
    ).toThrow(/publishable or legacy anon/);
    expect(() =>
      validateSupabaseTarget({
        url: "https://legalos-staging.supabase.co",
        key: "sb_secret_do_not_ship",
      }),
    ).toThrow(/publishable or legacy anon/);
  });

  it("rejects insecure, malformed and credential-bearing build URLs", () => {
    for (const url of [
      "http://legalos-staging.supabase.co",
      "not-a-url",
      "https://user:pass@legalos-staging.supabase.co",
      "https://legalos-staging.supabase.co/rest/v1",
      "https://legalos-staging.supabase.co?apikey=secret",
    ]) {
      expect(() =>
        validateSupabaseTarget({ url, key: "sb_publishable_staging_test" }),
      ).toThrow();
    }
  });

  it("allows only loopback HTTP for explicitly enabled local development", () => {
    expect(() =>
      validateSupabaseTarget({
        url: "http://127.0.0.1:54321",
        key: jwt("anon"),
        local: true,
      }),
    ).not.toThrow();
    expect(() =>
      validateSupabaseTarget({
        url: "http://192.168.1.20:54321",
        key: jwt("anon"),
        local: true,
      }),
    ).toThrow(/loopback/);
  });

  it("replaces only the expected generated client constants", () => {
    const source = [
      'export const SUPABASE_URL = "https://generated.supabase.co";',
      'export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_generated";',
    ].join("\n");
    const output = replaceGeneratedSupabaseConfig(
      source,
      "https://ci-legalos.invalid",
      "sb_publishable_ci_only",
    );
    expect(output).toContain('export const SUPABASE_URL = "https://ci-legalos.invalid";');
    expect(output).toContain('export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ci_only";');
    expect(() =>
      replaceGeneratedSupabaseConfig(
        source.replace("SUPABASE_URL", "SUPABASE_ENDPOINT"),
        "https://ci-legalos.invalid",
        "sb_publishable_ci_only",
      ),
    ).toThrow(/Generated Supabase configuration changed/);
  });
});
