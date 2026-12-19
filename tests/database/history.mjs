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
for (const [path, object] of before) {
  assert.equal(after.get(path), object, `Published migration changed or removed: ${path}`);
}
const sql = (paths) => [...paths.keys()].filter((path) => path.endsWith(".sql")).sort();
const added = sql(after).filter((path) => !before.has(path));
const previous = sql(before).at(-1);
const handover = readFileSync("docs/DEVELOPMENT-HANDOVER.md", "utf8");
for (const path of added) {
  assert.ok(!previous || path > previous, `Backdated migration: ${path}`);
  const version = path.split("/").pop().slice(0, 14);
  assert.ok(
    handover.includes(version),
    `Record migration ${version} and application status in docs/DEVELOPMENT-HANDOVER.md`,
  );
}
console.log(`Preserved ${before.size} migration files. Checked ${added.length} additions.`);
