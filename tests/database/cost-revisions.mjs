import assert from "node:assert/strict";
export async function verifyCosts(db, second, login, restrict, grant, revokeDuring) {
  const sql = `select record_cost_revision(md5('firm')::uuid,md5('matter')::uuid,md5('client')::uuid,'GBP',$1,$2,'Review rationale',$3)`;
  const plan = {
    budget: 10000,
    billed: 0,
    extra: 100,
    phases: [{ name: "Review", millis: 100, rate: 12345 }],
  };
  const first = [0, "submit", plan];
  await revokeDuring(sql, first, /restricted/);
  for (const n of [3, 4]) {
    await login(second, n);
    await assert.rejects(second.query(sql, first), /Billing access/);
  }
  await login(second, 2);
  await assert.rejects(db.query(sql.replace("'client'", "'other'"), first), /restricted/);
  await assert.rejects(db.query(sql, [0, "submit", { ...plan, billed: 10 }]), /amounts/);
  await assert.rejects(
    db.query(sql, [0, "submit", { ...plan, phases: [{ name: "", rate: 1, millis: 1 }] }]),
    /phase/,
  );
  await db.query(sql, first);
  await assert.rejects(db.query(sql, first), /Revision changed/);
  await assert.rejects(db.query(sql, [1, "approved", {}]), /reviewer/);
  await assert.rejects(second.query(sql, [1, "withdrawn", {}]), /reviewer/);
  await assert.rejects(second.query("update cost_revisions set status='approved'"), {
    code: "42501",
  });
  await revokeDuring(sql, [1, "approved", {}], /restricted/);
  await second.query(sql, [1, "approved", {}]);
  await assert.rejects(second.query(sql, [1, "returned", {}]), /reviewer/);
  const results = await Promise.allSettled([
    db.query(sql, [1, "submit", plan]),
    second.query(sql, [1, "submit", plan]),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const rows = (
    await db.query(
      "select revision,status,projected_cents::int total,submitted_by=auth.uid() mine from cost_revisions order by revision",
    )
  ).rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].total, 1335);
  assert.equal(rows[0].status, "approved");
  await (rows[1].mine ? second : db).query(sql, [2, "returned", {}]);
  await second.query(sql, [2, "submit", plan]);
  await second.query(sql, [3, "withdrawn", {}]);
  const aud = sql.replace("'GBP'", "'AUD'");
  const amount = await db.query(
    "select sum(amount_cents)::int billed from invoices where matter_id=md5('matter')::uuid and status<>'void' and currency='AUD'",
  );
  await db.query(aud, [0, "submit", { ...plan, billed: amount.rows[0].billed }]);
  await db.query(
    `select create_firm_invoice(md5('firm')::uuid,md5('matter')::uuid,null,current_date,null,null,'[{"description":"Additional fee","quantity":1,"unitPriceCents":100}]',gen_random_uuid())`,
  );
  await assert.rejects(second.query(aud, [1, "approved", {}]), /Invoices changed/);
  await second.query(aud, [1, "returned", {}]);
  await db.query(restrict);
  assert.equal((await second.query("select * from cost_revisions")).rowCount, 0);
  await db.query(grant);
  console.log("Passed cost revision separation, competing saves, scope, rounding and revocation");
}
