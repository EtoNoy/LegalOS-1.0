import { Buffer } from "node:buffer";

export type SupabaseTarget = {
  url: string;
  key: string;
  local?: boolean;
};

export function validateSupabaseTarget({ url, key, local = false }: SupabaseTarget): void {
  if (!url || !key) {
    throw new Error("A Supabase URL and publishable key are required for this build target.");
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("The configured Supabase URL is invalid.");
  }

  const hasCredentials = Boolean(parsed.username || parsed.password);
  const hasSuffix = Boolean(parsed.search || parsed.hash);
  if (local) {
    if (
      parsed.protocol !== "http:" ||
      parsed.hostname !== "127.0.0.1" ||
      !parsed.port ||
      parsed.pathname !== "/" ||
      hasCredentials ||
      hasSuffix
    ) {
      throw new Error("Local development must use the loopback Supabase URL.");
    }
  } else if (
    parsed.protocol !== "https:" ||
    !parsed.hostname ||
    parsed.pathname !== "/" ||
    hasCredentials ||
    hasSuffix
  ) {
    throw new Error("Build and preview targets must use a clean HTTPS Supabase URL.");
  }

  if (
    key.startsWith("sb_publishable_") &&
    key.length > "sb_publishable_".length &&
    /^[A-Za-z0-9_-]+$/.test(key)
  ) {
    return;
  }

  let role: unknown;
  try {
    const payload = key.split(".")[1] ?? "";
    role = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).role;
  } catch {
    role = undefined;
  }

  if (role !== "anon") {
    throw new Error("Only Supabase publishable or legacy anon keys may be used in the browser.");
  }
}

export function replaceGeneratedSupabaseConfig(code: string, url: string, key: string): string {
  const urlDeclaration = /export const SUPABASE_URL = "[^"]+";/;
  const keyDeclaration = /export const SUPABASE_PUBLISHABLE_KEY = "[^"]+";/;

  if (!urlDeclaration.test(code) || !keyDeclaration.test(code)) {
    throw new Error("Generated Supabase configuration changed. Refusing an unverified build.");
  }

  const transformed = code
    .replace(urlDeclaration, () => "export const SUPABASE_URL = " + JSON.stringify(url) + ";")
    .replace(
      keyDeclaration,
      () => "export const SUPABASE_PUBLISHABLE_KEY = " + JSON.stringify(key) + ";",
    );

  if (!transformed.includes(JSON.stringify(url)) || !transformed.includes(JSON.stringify(key))) {
    throw new Error("Supabase build target replacement could not be verified.");
  }

  return transformed;
}
