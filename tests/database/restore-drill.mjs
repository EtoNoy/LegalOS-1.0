import { Client } from "pg";
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

const [, , root, mode] = process.argv;
assert.ok(root.startsWith("/") && ["seed", "check"].includes(mode));
const db = new Client({ host: root, user: "postgres", database: "postgres", port: 5432 });
const manifest = join(root, "inventory.jsonl");
const catalog = join(root, "catalog.jsonl");
const recovered = join(root, "recovered");
const jsonl = (rows) => rows.map((row) => JSON.stringify(row) + "\n").join("");
async function seed() {
  await db.query(readFileSync("bootstrap.sql", "utf8"));
  const migrations = "../../supabase/migrations";
  for (const file of readdirSync(migrations)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    await db.query(readFileSync(join(migrations, file), "utf8"));
  }
  await db.query(readFileSync("principals.sql", "utf8"));
  const {
    rows: [doc],
  } = await db.query("select firm_id,id from documents");
  const inventory = [];
  for (const version of [1, 2]) {
    const bytes = Buffer.from("%PDF-1.4\nSynthetic recovery fixture " + version + "\n%%EOF");
    const path = doc.firm_id + "/" + doc.id + "/" + version + ".pdf";
    const item = {
      bucket: "legal-documents",
      firm_id: doc.firm_id,
      document_id: doc.id,
      version_id: randomUUID(),
      path,
      size: bytes.length,
      content_type: "application/pdf",
      status: "available",
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
    inventory.push(item);
    const target = join(root, "objects", path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    await db.query(
      `insert into document_versions(id,firm_id,document_id,version_number,storage_path,original_filename,
 uploaded_by,status,file_size,mime_type,content_sha256) values($1,$2,$3,$4,$5,'Brief.pdf',auth.uid(),'available',$6,$7,$8)`,
      [
        item.version_id,
        item.firm_id,
        item.document_id,
        version,
        path,
        item.size,
        item.content_type,
        item.sha256,
      ],
    );
    await db.query("insert into storage.objects(bucket_id,name) values ($1,$2)", [
      item.bucket,
      path,
    ]);
    await db.query("update documents set current_version_id=$1 where id=$2", [
      item.version_id,
      item.document_id,
    ]);
  }
  for (const item of inventory) item.current_version_id = inventory[1].version_id;
  await db.query("update matters set is_restricted=true");
  writeFileSync(manifest, jsonl(inventory));
  const catalogRows = await db.query(readFileSync("../../scripts/recovery/restored_catalog.sql", "utf8"));
  writeFileSync(catalog, jsonl(catalogRows.rows.map((row) => JSON.parse(row.entry))));
}
async function check() {
  const {
    rows: [location],
  } = await db.query("show data_directory");
  assert.equal(location.data_directory, join(root, "restored"));
  await db.query("begin read only; set local role authenticated");
  for (const actor of [1, 2, 3, 4]) {
    await db.query("select set_config('request.jwt.claim.sub',md5($1)::uuid::text,true)", [
      String(actor),
    ]);
    const {
      rows: [counts],
    } = await db.query(
      "select (select count(*)::int from documents) docs,(select count(*)::int from document_versions) versions",
    );
    assert.deepEqual(counts, actor === 1 ? { docs: 1, versions: 2 } : { docs: 0, versions: 0 });
  }
  await db.query("rollback");
  await db.query("set row_security=off; set default_transaction_read_only=on");
  const { rows } = await db.query(
    readFileSync("../../scripts/recovery/restored_catalog.sql", "utf8"),
  );
  const entries = rows.map((row) => JSON.parse(row.entry));
  writeFileSync(catalog, jsonl(entries));
  const expected = readFileSync(manifest, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const {
    rows: [doc],
  } = await db.query("select current_version_id from documents");
  assert.equal(doc.current_version_id, expected[1].version_id);
  const verify = (code) => {
    const result = spawnSync(
      "python3",
      [
        "-B",
        "../../scripts/recovery/verify_restore.py",
        manifest,
        recovered,
        "--catalog",
        catalog,
        "--require-current",
      ],
      { encoding: "utf8" },
    );
    assert.equal(result.status, code, result.stderr);
    return JSON.parse(result.stdout);
  };
  assert.equal(verify(0).verified, 2);
  const target = join(recovered, expected[0].path);
  const original = readFileSync(target);
  const damaged = Buffer.from(original);
  damaged[0] ^= 1;
  writeFileSync(target, damaged);
  assert.equal(verify(1).damaged, 1);
  writeFileSync(target, original);
  writeFileSync(
    catalog,
    jsonl([entries[0], { ...entries[1], version_id: randomUUID() }, entries[2]]),
  );
  assert.equal(verify(1).catalog.different, 1);
  // A valid older version can pass relational integrity checks.
  writeFileSync(
    catalog,
    jsonl(
      entries.map((row, i) => (i ? { ...row, current_version_id: expected[0].version_id } : row)),
    ),
  );
  assert.equal(verify(1).catalog.different, 2);
  writeFileSync(catalog, jsonl(entries));
  assert.equal(verify(0).verified, 2);
  console.log(
    "Passed isolated cold restore, current revision, byte corruption and catalog drift checks",
  );
}
await db.connect();
try {
  if (mode === "seed") await seed();
  else await check();
} finally {
  await db.end();
}
