import { verifyRequirements } from "./requirements.mjs";
import { verifyRequirementTemplates } from "./requirements-templates.mjs";
import { verifyAiRateLimit } from "./ai-rate-limit.mjs";
import { verifyCosts } from "./cost-revisions.mjs";
import { verifyTimeBilling } from "./time-billing.mjs";
import { verifyProfilePages } from "./profile-pages.mjs";
import { contend } from "./contention.mjs";
import { verifyPublic } from "./public.mjs";
import { verifyDefiners } from "./definers.mjs";
import { verifyRegister } from "./register.mjs";
import { verifyDocuments } from "./documents.mjs";
import { verifyConversion } from "./conversion.mjs";
import { verifyBilling, verifyCurrencyVisibility } from "./billing.mjs";
import { Client } from "pg";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const migrations = new URL("../../supabase/migrations/", import.meta.url);
const files = readdirSync(migrations)
  .filter((f) => f.endsWith(".sql"))
  .sort();
const versions = files.map((f) => {
  assert.match(f, /^\d{14}_.+\.sql$/);
  return f.slice(0, 14);
});
assert.equal(new Set(versions).size, files.length, "Duplicate migration versions");

// Only connect through the private Unix socket of the test cluster.
const config = { host: process.argv[2], user: "postgres", port: 5432, database: "postgres" };
assert.ok(config.host?.startsWith("/"), "Supply an absolute test socket directory");
const db = new Client(config);
await db.connect();
try {
  await db.query(readFileSync(new URL("bootstrap.sql", import.meta.url), "utf8"));
  for (const file of files) {
    try {
      await db.query(readFileSync(new URL(file, migrations), "utf8"));
    } catch (error) {
      console.error(file);
      throw error;
    }
  }
  console.log("Replayed", files.length, "migrations");
  await verifyDefiners(db);
  await db.query(readFileSync(new URL("principals.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("access.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("matter-ai.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("ask-history.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("ask-actions.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("ai-index.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("intake.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("browser-quarantine.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("discovery.sql", import.meta.url), "utf8"));
  if (process.env.LEGALOS_SCALE_TEST === "1") {
    const start = Date.now();
    const steps = await db.query(readFileSync(new URL("firm-scale.sql", import.meta.url), "utf8"));
    const times = Object.assign({}, ...steps.flatMap((step) => step.rows));
    console.log(
      "Publish ms",
      times.publication_end - times.publication_start,
      "Two searches ms",
      times.search_end - times.search_start,
      "Discovery ms", times.discovery_end - times.discovery_start,
    );
    console.log("Passed 15,000 document search fixture including setup (ms)", Date.now() - start);
  }
  await db.query(readFileSync(new URL("drafting.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("draft-review.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("crm-register.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("crm-stages.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("crm-intake.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("crm-client-relationships.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("crm-automation.sql", import.meta.url), "utf8"));
  await db.query(readFileSync(new URL("crm-direct-followups.sql", import.meta.url), "utf8"));
  console.log("Passed rollback-only draft review, conflict, role and access checks");
  const catalogSQL = readFileSync(
    new URL("../../scripts/recovery/restored_catalog.sql", import.meta.url),
    "utf8",
  );
  async function inventory() {
    const result = await db.query(catalogSQL);
    return result.rows.map((row) => JSON.parse(row.entry));
  }
  const [summary, ...entries] = await inventory();
  assert.deepEqual(summary, {
    format: "legalos-restore-v1",
    objects: 4,
    unlinked: 0,
    missing_available: 0,
    invalid_cleanup: 0,
    absent_transfers: 0,
    invalid_current: 0,
  });
  assert.equal(entries.length, 4);
  assert.equal(
    entries.filter((row) => row.present && row.linked && row.status === "available").length,
    2,
  );
  await db.query("begin");
  await db.query("delete from storage.objects where right(name,5) in ('1.pdf','4.pdf')");
  await db.query("insert into storage.objects(bucket_id,name) values ('legal-documents','orphan')");
  const [faults] = await inventory();
  assert.equal(faults.unlinked, 1);
  assert.equal(faults.missing_available, 1);
  assert.equal(faults.absent_transfers, 1);
  await db.query("rollback");
  console.log("Passed restore catalog and missing, orphaned and pending object checks");
  const second = new Client(config);
  await second.connect();
  try {
    async function login(client, n) {
      await client.query("set role authenticated; set statement_timeout='6s'");
      await client.query("select set_config('request.jwt.claim.sub',md5($1)::uuid::text,false)", [
        String(n),
      ]);
    }
    async function visibility(client, allowed) {
      const { rows } = await client.query(`
        select (select count(*)::int from matters) matters,
               (select count(*)::int from communications) correspondence,
               (select count(*)::int from documents) docs,
               (select count(*)::int from document_versions) versions,
               array(select right(name,5) from storage.objects order by name) objects`);
      assert.deepEqual(
        rows[0],
        allowed
          ? { matters: 1, correspondence: 1, docs: 1, versions: 4, objects: ["1.pdf", "2.pdf"] }
          : { matters: 0, correspondence: 0, docs: 0, versions: 0, objects: [] },
      );
    }
    await verifyPublic(db, second, login);
    const ids = "md5('firm')::uuid,md5('matter')::uuid";
    const restrict = `select set_matter_access(${ids},true,'{}')`;
    const grant = `select set_matter_access(${ids},true,array[md5('2')::uuid])`;
    const task = `insert into tasks(firm_id,matter_id,title) values(${ids},'Review brief')`;
    const time = `select record_matter_time_entry(${ids},'Review',6,current_date-1)`;
    await login(db, 1);
    await db.query("begin");
    const startup = await db.query("select create_firm(' Practice ') id");
    const { rows } = await db.query(
      "select count(*)::int n from document_folders f join firm_memberships m using(firm_id) where f.firm_id=$1 and m.user_id=auth.uid() and m.role='owner' and m.status='active' and f.scope='firm'",
      [startup.rows[0].id],
    );
    assert.equal(rows[0].n, 7);
    await db.query("rollback");
    console.log("Passed authenticated firm creation and folder provisioning");
    await visibility(db, true);
    for (const n of [3, 4, 2]) {
      await login(second, n);
      await visibility(second, n === 2);
      await assert.rejects(second.query(grant), /Only active firm owners/);
      await assert.rejects(second.query("delete from document_versions"), { code: "42501" });
    }
    await db.query(restrict);
    await visibility(second, false);
    await visibility(db, true);
    await db.query(grant);
    await visibility(second, true);
    await second.query(task);
    await second.query(time);
    console.log(
      "Passed firm, suspension, grant, correspondence, history and Storage visibility checks",
    );

    // Verify actual lock contention before committing each revocation.
    async function revokeDuring(write, values = [], denied = /access is restricted/) {
      const { error } = await contend(db, second, restrict, write, values);
      assert.match(error?.message ?? "", denied);
      await db.query(grant);
    }
    await revokeDuring(task);
    await revokeDuring(time);
    const batch = `select * from create_firm_tasks_batch(${ids},auth.uid(),$1::jsonb)`;
    const checklist = [
      { title: "Review", due_at: "2027-02-01T12:00:00Z" },
      { title: "File", due_at: "2027-02-02T12:00:00Z" },
    ];
    await revokeDuring(batch, [JSON.stringify(checklist)]);
    await revokeDuring(`select public.decide_ask_plan(${ids},gen_random_uuid(),true,$1::jsonb)`, [JSON.stringify(checklist)]);
    await assert.rejects(
      second.query(batch, [JSON.stringify([...checklist, { title: "" }])]),
      /title and due date/,
    );
    const original = await second.query(
      `insert into matter_events(firm_id,matter_id,title,starts_at) values (${ids},'Mention',now()) returning id`,
    );
    const adjourn =
      "select adjourn_matter_event(md5('firm')::uuid,$1,'hearing','Rescheduled',now()+interval '1 day')";
    await revokeDuring(adjourn, [original.rows[0].id], /do not have access/);
    assert.deepEqual((await db.query("select status from matter_events")).rows, [
      { status: "scheduled" },
    ]);
    await second.query(adjourn, [original.rows[0].id]);
    assert.deepEqual((await db.query("select status from matter_events order by status")).rows, [
      { status: "adjourned" },
      { status: "scheduled" },
    ]);
    for (const table of ["tasks", "matter_time_entries"]) {
      assert.equal((await db.query("select count(*)::int n from " + table)).rows[0].n, 1);
    }
    console.log("Passed task, checklist, time and adjournment revocation checks");
    const initial = await db.query("select id, updated_at::text stamp from tasks");
    const taskRow = initial.rows[0];
    await db.query("update tasks set title='Revised deadline', due_at=current_date+1 where id=$1", [
      taskRow.id,
    ]);
    const assign =
      "update tasks set assignee_id=auth.uid() where id=$1 and updated_at=$2 and completed=false returning title, due_at";
    const stale = await second.query(assign, [taskRow.id, taskRow.stamp]);
    assert.equal(stale.rowCount, 0);
    const fresh = await second.query(
      "select updated_at::text stamp,due_at from tasks where id=$1",
      [taskRow.id],
    );
    const assigned = await second.query(assign, [taskRow.id, fresh.rows[0].stamp]);
    assert.deepEqual(assigned.rows, [{ title: "Revised deadline", due_at: fresh.rows[0].due_at }]);
    console.log("Passed stale task assignment and deadline preservation checks");
    await verifyRegister(db, second, restrict, grant, login);
    await verifyBilling(db, second, restrict, grant, revokeDuring);
    await verifyProfilePages(db, login);
    await verifyCurrencyVisibility(db, login);
    await verifyConversion(db, second);
    await verifyDocuments(db, second, restrict, grant, revokeDuring);
    await verifyTimeBilling(db, second, login, restrict, grant, revokeDuring);
    await verifyCosts(db, second, login, restrict, grant, revokeDuring);
    await verifyRequirements(db, second, login, restrict, grant, revokeDuring);
    await verifyRequirementTemplates(db, second, login, restrict, grant, revokeDuring);
    await verifyAiRateLimit(db, second, login);
  } finally {
    await second.end();
  }
} finally {
  await db.end();
}
