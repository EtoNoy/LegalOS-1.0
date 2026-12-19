import assert from "node:assert/strict";

export async function verifyBilling(owner, solicitor, restrict, grant, revokeDuring) {
  const firm = "md5('firm')::uuid";
  const draft = `select create_firm_invoice(${firm},md5('matter')::uuid,null,current_date,null,null,
    '[{"description":"Review","quantity":1.5,"unitPriceCents":10000}]',md5('invoice')::uuid) id`;
  const issue = `select issue_firm_invoice(${firm},$1) id`;
  const payment = `select record_invoice_payment(${firm},$1,$2,'bank_transfer',current_date-1,md5($3)::uuid) id`;
  await revokeDuring(draft, [], /restricted/);
  assert.equal((await owner.query("select id from invoices")).rowCount, 0);
  const {
    rows: [{ id }],
  } = await solicitor.query(draft);
  assert.equal((await solicitor.query(draft)).rows[0].id, id);
  await assert.rejects(solicitor.query(payment, [id, 5000, "first"]), /cannot accept/);
  await revokeDuring(issue, [id], /restricted/);
  assert.equal(
    (await owner.query("select status from invoices where id=$1", [id])).rows[0].status,
    "draft",
  );
  await solicitor.query(issue, [id]);
  await solicitor.query(issue, [id]);
  const first = [id, 5000, "first"];
  await revokeDuring(payment, first, /do not have access/);
  assert.equal((await owner.query("select id from payments")).rowCount, 0);
  const results = await Promise.all([owner.query(payment, first), solicitor.query(payment, first)]);
  assert.equal(results[0].rows[0].id, results[1].rows[0].id);
  await assert.rejects(solicitor.query(payment, [id, 1000, "first"]), /different payment details/);
  await assert.rejects(solicitor.query(payment, [id, 10001, "large"]), /exceeds/);
  await owner.query(restrict);
  await assert.rejects(solicitor.query(payment, first), /access/);
  await assert.rejects(solicitor.query(issue, [id]), /restricted/);
  await assert.rejects(solicitor.query(draft), /restricted/);
  for (const table of ["invoices", "payments", "invoice_items"]) {
    assert.equal((await solicitor.query("select * from " + table)).rowCount, 0);
  }
  await owner.query(grant);
  const final = await Promise.allSettled([
    owner.query(payment, [id, 10000, "second"]),
    solicitor.query(payment, [id, 10000, "third"]),
  ]);
  assert.equal(final.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(final.find((r) => r.status === "rejected").reason.message, /cannot accept/);
  assert.deepEqual(
    (
      await owner.query(`select status, amount_cents::int total,
    (select sum(amount_cents)::int from payments where invoice_id=i.id) paid,
    (select count(*)::int from payments where invoice_id=i.id) receipts
    from invoices i`)
    ).rows,
    [{ status: "paid", total: 15000, paid: 15000, receipts: 2 }],
  );
  console.log(
    "Passed invoice retry, concurrent payment, overpayment and restricted billing checks",
  );
}
