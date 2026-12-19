import assert from "node:assert/strict";
import { contend } from "./contention.mjs";

const firm = "md5('firm')::uuid";
const mint = `select create_calendar_feed_token(${firm}) token`;
const revoke = `select revoke_calendar_feed_token(${firm})`;
const feed = "select * from calendar_feed_events($1)";
const active = "select created_at from calendar_feed_tokens where revoked_at is null";

async function calendar(db, second, login) {
  for (const n of [3, 4]) {
    await login(db, n);
    await assert.rejects(db.query(mint), /membership is not active/);
    await assert.rejects(db.query(revoke), /membership is not active/);
  }
  await login(db, 2);
  await login(second, 2);
  const race = await contend(db, second, mint, mint);
  assert.ifError(race.error);
  const first = race.initial.rows[0].token;
  const replacement = race.result.rows[0].token;
  assert.notEqual(first, replacement);
  assert.equal((await db.query(active)).rowCount, 1);
  await db.query("reset role; begin");
  try {
    await db.query(`insert into matter_events(firm_id,matter_id,title,starts_at,kind,notes)
      values (${firm},md5('matter')::uuid,'Hearing',now(),'hearing','Private note')`);
    await db.query("set local role anon");
    for (const invalid of [null, "", "invalid", first]) {
      assert.equal((await db.query(feed, [invalid])).rowCount, 0);
    }
    const listed = await db.query(feed, [replacement]);
    assert.equal(listed.rowCount, 1);
    assert.deepEqual(Object.keys(listed.rows[0]), [
      "id",
      "kind",
      "title",
      "starts_at",
      "ends_at",
      "court",
      "location",
      "updated_at",
      "matter_title",
      "matter_reference",
      "client_name",
    ]);
    await db.query("reset role; update matters set is_restricted=true; set local role anon");
    assert.equal((await db.query(feed, [replacement])).rowCount, 0);
    await db.query("reset role; update matters set is_restricted=false");
    await db.query("update firm_memberships set status='suspended' where user_id=md5('2')::uuid");
    await db.query("set local role anon");
    assert.equal((await db.query(feed, [replacement])).rowCount, 0);
  } finally {
    await db.query("rollback");
  }
  await login(db, 2);
  const revoked = await contend(db, second, mint, revoke);
  assert.ifError(revoked.error);
  assert.equal((await db.query(active)).rowCount, 0);
  console.log("Passed concurrent calendar rotation, revocation, feed projection and access checks");
}

async function intake(db, second) {
  const info = "select * from public_intake_firm(md5('other')::uuid)";
  const submit = (email, trap = "") =>
    `select submit_public_enquiry(md5('other')::uuid,'Test Person','${email}',null,'Help',false,'${trap}')`;
  await db.query("reset request.jwt.claim.sub; set role anon");
  await second.query("reset request.jwt.claim.sub; set role anon");
  assert.equal((await db.query(info)).rowCount, 0);
  const contact = submit("a@example.invalid");
  await assert.rejects(db.query(contact), /not available/);
  await assert.rejects(db.query(mint), { code: "42501" });
  await db.query(
    "reset role; update firms set public_intake_enabled=true where id=md5('other')::uuid; set role anon",
  );
  assert.deepEqual((await db.query(info)).rows, [{ name: "Second", phone: null }]);
  await db.query(submit("bot@example.invalid", "bot"));
  await assert.rejects(db.query(submit("bad")), /valid email/);
  const duplicate = await contend(db, second, contact, submit("A@example.invalid"));
  assert.ifError(duplicate.error);
  for (let n = 1; n <= 18; n++) await db.query(submit(`test${n}@example.invalid`));
  const last = await contend(
    db,
    second,
    submit("final@example.invalid"),
    submit("extra@example.invalid"),
  );
  assert.match(last.error?.message ?? "", /phone the office/);
  await db.query("reset role");
  const total = await db.query(
    "select count(*)::int n from enquiries where firm_id=md5('other')::uuid",
  );
  assert.equal(total.rows[0].n, 20);
  console.log(
    "Passed anonymous intake visibility, validation, honeypot, concurrent deduplication and hourly cap",
  );
}

export async function verifyPublic(db, second, login) {
  await calendar(db, second, login);
  await intake(db, second);
  for (const session of [db, second]) {
    await session.query("reset role; reset request.jwt.claim.sub");
  }
}
