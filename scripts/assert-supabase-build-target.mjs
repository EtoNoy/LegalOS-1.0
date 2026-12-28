import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(".output");
const expectedUrl = process.env.VITE_SUPABASE_URL;
const expectedKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!existsSync(root) || !expectedUrl || !expectedKey) {
  throw new Error("The production bundle or configured CI Supabase target is missing.");
}

function collect(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...collect(path));
    else if (/\.(?:mjs|js|html|json)$/.test(entry.name)) files.push(path);
  }
  return files;
}

const files = collect(root);
let urlFound = false;
let keyFound = false;
let generatedTargetFound = false;
for (const file of files) {
  const contents = readFileSync(file, "utf8");
  if (contents.includes(expectedUrl)) urlFound = true;
  if (contents.includes(expectedKey)) keyFound = true;
  if (
    contents.includes("https://lxrairlqtdyfdoasuytw.supabase.co") ||
    contents.includes("sb_publishable_Yq_SE9GgH-ZGxOFVBDksIw_giRkZfOj")
  ) {
    generatedTargetFound = true;
  }
}

if (!urlFound || !keyFound || generatedTargetFound) {
  throw new Error("Production output does not exclusively use the configured Supabase target.");
}
process.stdout.write("Verified configured Supabase URL and publishable key in production output.\n");
