import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

// This deployment is tied to the existing synthetic project. Never copy a service key.
const client = readFileSync("src/integrations/supabase/client.ts", "utf8");
const url = client.match(/export const SUPABASE_URL = "([^"]+)"/)?.[1];
const key = client.match(/export const SUPABASE_PUBLISHABLE_KEY = "(sb_publishable_[\w-]+)"/)?.[1];
const commit = process.env.RENDER_GIT_COMMIT;
if (
  !key ||
  url !== "https://lxrairlqtdyfdoasuytw.supabase.co" ||
  !/^[a-f0-9]{40}$/.test(commit ?? "")
)
  throw Error("Missing staging target or revision");
const env = {
  ...process.env,
  VITE_SUPABASE_URL: url,
  VITE_SUPABASE_PUBLISHABLE_KEY: key,
  VITE_STAGING_REVISION: commit,
  NITRO_PRESET: "node-middleware",
};
delete env.STAGING_ACCESS_CODE;
execFileSync("bun", ["run", "build"], { env, stdio: "inherit" });
if (JSON.parse(readFileSync(".output/nitro.json", "utf8")).preset !== "node-middleware")
  throw Error("Wrong staging preset");
writeFileSync(".output/staging.json", JSON.stringify({ commit, url, key }));
