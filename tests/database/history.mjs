import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

function tree(ref) {
  const paths = execFileSync("git", ["ls-tree", "-r", ref, "--", "supabase/migrations"], {
    encoding: "utf8",
  });
  return new Map(
    paths
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [object, path] = line.split("\t");
        return [path, object];
      }),
  );
}

const base = process.argv[2];
assert.match(base, /^[0-9a-f]{40}$/);
const before = tree(base);
const after = tree("HEAD");
// One narrowly scoped correction is permitted because this new migration was
// caught by clean PostgreSQL replay before any hosted application. Its old
// and corrected blob hashes are fixed here; all other published migrations
// remain byte-for-byte immutable.
const approvedRepairs = new Map([
  ["supabase/migrations/20261221200000_template_reconciliation_decisions.sql", {
    before: "fe65cd1d393fc48e4149dbf8244e5a666394f43b",
    after: "1e6e3923f3a1eb63766e086b201b13e51644a757",
  }],
]);
for (const [path, object] of before) {
  const current = after.get(path);
  if (current === object) continue;
  const repair = approvedRepairs.get(path);
  assert.ok(
    repair && repair.before === object && repair.after === current,
    `Published migration changed or removed: ${path}`,
  );
}
const sql = (paths) => [...paths.keys()].filter((path) => path.endsWith(".sql")).sort();
const added = sql(after).filter((path) => !before.has(path));
const previous = sql(before).at(-1);
const handover = readFileSync("docs/DEVELOPMENT-HANDOVER.md", "utf8");
for (const path of added) {
  // Discovery was already applied on the hosted ledger while main added five
  // later repository-only migrations. Preserve its exact ledger timestamp and blob.
  const concurrentDiscovery =
    path === "supabase/migrations/20261228070620_workspace_discovery.sql" &&
    after.get(path) === "100644 blob 9c3227cdfa306e40f912b64dd195a0fb138ae793" &&
    before.has("supabase/migrations/20261228013551_managed_intake.sql") &&
    before.has("supabase/migrations/20261228210000_require_document_version_checksum_before_finalization.sql");
  assert.ok(!previous || path > previous || concurrentDiscovery, `Backdated migration: ${path}`);
  const version = path.split("/").pop().slice(0, 14);
  assert.ok(
    handover.includes(version),
    `Record migration ${version} and application status in docs/DEVELOPMENT-HANDOVER.md`,
  );
}
console.log(`Preserved ${before.size} migration files. Checked ${added.length} additions.`);
