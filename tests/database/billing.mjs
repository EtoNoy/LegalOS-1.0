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

// Same client, different matters. Restrict only the AUD matter and verify
// every balance and collection projection, including the paid invoice above.
export async function verifyCurrencyVisibility(db, login) {
  const firm = "md5('firm')::uuid";
  const issue = async (matter, partial) => {
    const {
      rows: [{ id }],
    } = await db.query(
      `
      select create_firm_invoice(${firm},md5($1)::uuid,null,current_date-10,current_date-4,null,
      '[{"description":"Advice","quantity":2,"unitPriceCents":5000}]',gen_random_uuid()) id`,
      [matter],
    );
    await db.query(`select issue_firm_invoice(${firm},$1)`, [id]);
    await db.query(
      `select record_invoice_payment(${firm},$1,$2,'bank_transfer',current_date-1,gen_random_uuid())`,
      [id, partial],
    );
    return id;
  };
  await db.query("begin");
  try {
    await login(db, 1);
    await db.query(`insert into matters(id,firm_id,title,client_id)
      values(md5('second')::uuid,${firm},'Separate engagement',md5('client')::uuid)`);
    const aud = await issue("matter", 1500);
    await db.query(`insert into firm_settings(firm_id,billing) values(${firm},'{"currency":"NZD","taxRate":10}')
      on conflict(firm_id) do update set billing=excluded.billing`);
    await db.query("savepoint decimal_check");
    await db.query(`update firm_settings set billing='{"taxRate":25}' where firm_id=${firm}`);
    const decimal =
      await db.query(`select create_firm_invoice(${firm},md5('matter')::uuid,null,current_date,null,null,
      '[{"description":"First","quantity":1.005,"unitPriceCents":100},
        {"description":"Second","quantity":1.005,"unitPriceCents":100}]',gen_random_uuid()) id`);
    const amounts = await db.query(
      "select subtotal_cents::int subtotal, tax_cents::int tax, amount_cents::int total from invoices where id=$1",
      [decimal.rows[0].id],
    );
    assert.deepEqual(amounts.rows[0], { subtotal: 202, tax: 51, total: 253 });
    await db.query("rollback to decimal_check");
    const nzd = await issue("second", 3000);
    await db.query(`select set_matter_access(${firm},md5('matter')::uuid,true,'{}')`);
    const totals = `select invoice_id,paid_cents::int paid from get_invoice_payment_totals(${firm},$1::uuid[]) order by paid`;
    const report = `select get_firm_analytics(${firm},current_date-7,current_date)->'overview' data`;
    const outstanding = (currency, amountCents) => ({
      currency,
      invoiceCount: 1,
      amountCents,
      overdueInvoiceCount: 1,
      overdueCents: amountCents,
    });
    const reconcileDay = `select i.currency, p.method, sum(p.amount_cents)::int cents
      from payments p left join invoices i on i.id=p.invoice_id and i.firm_id=p.firm_id
      where p.firm_id=${firm} and p.paid_on between current_date-1 and current_date-1
      group by i.currency,p.method order by i.currency`;
    const bank = { currency: "NZD", method: "bank_transfer", cents: 3000 };
    assert.deepEqual((await db.query(reconcileDay)).rows, [
      { currency: "AUD", method: "bank_transfer", cents: 16500 },
      bank,
    ]);
    const fees = `select * from client_fee_balances(${firm},md5('client')::uuid,current_date)`;
    const bucket = (currency, cents) => ({
      currency,
      outstanding_cents: cents,
      overdue_cents: cents,
      open_invoices: "1",
      overdue_invoices: "1",
    });
    const local = bucket("AUD", "8500");
    const foreign = bucket("NZD", "8000");
    assert.deepEqual((await db.query(fees)).rows, [local, foreign]);
    const focusedFees = `select * from client_fee_balances(${firm},md5('client')::uuid,current_date,md5('matter')::uuid)`;
    assert.deepEqual((await db.query(focusedFees)).rows, [local]);
    assert.deepEqual(
      (await db.query(fees.replace("current_date", "current_date-4"))).rows,
      [local, foreign].map((row) => ({ ...row, overdue_cents: "0", overdue_invoices: "0" })),
    );
    await db.query("savepoint client_only");
    const direct =
      await db.query(`select create_firm_invoice(${firm},null,md5('client')::uuid,current_date,current_date,null,
      '[{"description":"Direct","quantity":1,"unitPriceCents":100}]',gen_random_uuid()) id`);
    await db.query(`select issue_firm_invoice(${firm},$1)`, [direct.rows[0].id]);
    assert.deepEqual((await db.query(fees)).rows, [
      local,
      { ...foreign, outstanding_cents: "8110", open_invoices: "2" },
    ]);
    assert.deepEqual((await db.query(focusedFees)).rows, [local]);
    await db.query("rollback to client_only");
    const full = (await db.query(report)).rows[0].data;
    assert.deepEqual(full.outstandingByCurrency, [
      outstanding("AUD", 8500),
      outstanding("NZD", 8000),
    ]);
    assert.deepEqual(full.collectedByCurrency, [
      { currency: "AUD", amountCents: 16500 },
      { currency: "NZD", amountCents: 3000 },
    ]);
    const visible = { invoice_id: nzd, paid: 3000 };
    assert.deepEqual((await db.query(totals, [[aud, nzd]])).rows, [
      { invoice_id: aud, paid: 1500 },
      visible,
    ]);
    await login(db, 2);
    assert.deepEqual((await db.query(reconcileDay)).rows, [bank]);
    assert.deepEqual((await db.query(fees)).rows, [foreign]);
    for (const denied of [
      focusedFees,
      fees.replace("md5('firm')", "md5('other')"),
      fees.replace("md5('client')", "md5('unknown')"),
    ]) {
      await db.query("savepoint denied_scope");
      await assert.rejects(db.query(denied), { code: "42501" });
      await db.query("rollback to denied_scope");
    }
    const scoped = (await db.query(report)).rows[0].data;
    assert.deepEqual(scoped.outstandingByCurrency, [outstanding("NZD", 8000)]);
    assert.deepEqual(scoped.collectedByCurrency, [{ currency: "NZD", amountCents: 3000 }]);
    assert.deepEqual((await db.query(totals, [[aud, nzd, nzd]])).rows, [visible]);
    const items = `select description from get_firm_invoice_items(${firm},$1)`;
    assert.deepEqual((await db.query(items, [nzd])).rows, [{ description: "Advice" }]);
    await assert.rejects(db.query(items, [aud]), { code: "42501" });
    console.log(
      "Passed mixed-currency tax, partial payments, line items and ethical-wall analytics",
    );
  } finally {
    await db.query("rollback");
  }
}
