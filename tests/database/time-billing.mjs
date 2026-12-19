import assert from "node:assert/strict";
export async function verifyTimeBilling(db, second, login, restrict, grant, revokeDuring) {
  await login(db, 1);
  await login(second, 2);
  await db.query(grant);
  const draft = `select draft_time_invoice(md5('firm')::uuid,md5('matter')::uuid,md5('client')::uuid,current_date,'AUD',0,$1,null)`;
  const entries = (
    await db.query(
      "select id,updated_at::text updated from matter_time_entries where matter_id=md5('matter')::uuid and duration_minutes=6",
    )
  ).rows;
  const line = { ...entries[0], description: "Client review", rate: 12345 };
  const run = (client, lines) => client.query(draft, [JSON.stringify(lines)]);
  await revokeDuring(draft, [JSON.stringify([line])], /restricted/);
  for (const user of [3, 4]) {
    await login(second, user);
    await assert.rejects(run(second, [line]), /Billing access/);
  }
  await login(second, 2);
  await assert.rejects(run(db, [line, line]), /distinct/);
  await assert.rejects(run(db, [{ ...line, updated: "2020-01-01" }]), /changed/);
  await assert.rejects(run(db, [{ ...line, rate: 0 }]), /hourly/);
  await assert.rejects(
    db.query(draft.replace("'AUD'", "'GBP'"), [JSON.stringify([line])]),
    /currency/,
  );
  await assert.rejects(second.query("delete from time_invoice_links"), { code: "42501" });
  const before = (await db.query("select id from invoices")).rowCount;
  const results = await Promise.allSettled([run(db, [line]), run(second, [line])]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1, JSON.stringify(results));
  assert.match(results.find((r) => r.status === "rejected").reason.message, /linked/);
  assert.equal((await db.query("select id from invoices")).rowCount, before + 1);
  assert.deepEqual(
    (
      await second.query(
        "select i.status,i.amount_cents::int amount,l.minutes from time_invoice_links l join invoices i on i.id=l.invoice_id",
      )
    ).rows,
    [{ status: "draft", amount: 1235, minutes: 6 }],
  );
  await db.query(restrict);
  assert.equal((await second.query("select * from time_invoice_links")).rowCount, 0);
  await db.query(grant);
  console.log(
    "Passed time draft allocation, currency rollback, rounding, concurrency and revocation checks",
  );
}
