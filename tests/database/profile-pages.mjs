import assert from "node:assert/strict";

export async function verifyProfilePages(db, login) {
  const firm = "md5('firm')::uuid";
  const client = "md5('client')::uuid";
  const matter = "md5('matter')::uuid";
  await db.query("begin");
  try {
    await login(db, 1);
    await db.query(`insert into matters(id,firm_id,client_id,title)
      select md5('paged-'||i)::uuid,${firm},${client},'Paged matter '||i
      from generate_series(1,102) i`);
    const pages = async (table, condition, size) => {
      const sql = `select id from ${table} where firm_id=${firm} and ${condition}
        order by ${table === "tasks" ? "due_at asc" : "created_at desc"},id desc limit $1 offset $2`;
      const first = (await db.query(sql, [size, 0])).rows;
      const second = (await db.query(sql, [size, size])).rows;
      const ids = new Set([...first, ...second].map((r) => r.id));
      assert.equal(first.length, size);
      assert.equal(ids.size, size + second.length);
      return ids;
    };
    const search = `select id from matters where firm_id=${firm} and client_id=${client}
      and status <> 'closed' and (title ilike '%paged%' or reference ilike '%paged%' or practice_area ilike '%paged%')
      order by created_at desc,id desc limit 20 offset 100`;
    assert.equal((await db.query(search)).rowCount, 2);
    const directory = await pages("matters", `client_id=${client}`, 100);
    assert.equal(directory.size, 103);
    const focused = `select id from matters where firm_id=${firm} and client_id=${client} and id=${matter}`;
    const target = (await db.query(focused)).rows[0].id;
    assert.ok(directory.has(target));
    await db.query(`select create_firm_invoice(${firm},${matter},null,current_date,null,null,
      '[{"description":"Page test","quantity":1,"unitPriceCents":100}]',gen_random_uuid())
      from generate_series(1,201)`);
    const invoices = await pages("invoices", `matter_id=${matter}`, 200);
    assert.equal(invoices.size, 202);
    const fees = `select * from client_fee_balances(${firm},${client},current_date)`;
    assert.deepEqual((await db.query(fees)).rows, []);
    await db.query(
      `select issue_firm_invoice(${firm},id) from invoices where matter_id=${matter} and status='draft'`,
    );
    assert.deepEqual((await db.query(fees)).rows, [
      {
        currency: "AUD",
        outstanding_cents: "20100",
        overdue_cents: "0",
        open_invoices: "201",
        overdue_invoices: "0",
      },
    ]);
    assert.equal(
      (
        await db.query(
          "select has_function_privilege('anon','public.client_fee_balances(uuid,uuid,date,uuid)','EXECUTE') allowed",
        )
      ).rows[0].allowed,
      false,
    );
    for (const [table, field] of [
      ["tasks", "title"],
      ["documents", "name"],
    ]) {
      await db.query(`insert into ${table}(firm_id,matter_id,${field})
        select ${firm},${matter},'Paged record '||i from generate_series(1,201) i`);
      const records = await pages(table, `matter_id=${matter}`, 200);
      const count = await db.query(
        `select count(*)::int n from ${table} where matter_id=${matter}`,
      );
      assert.equal(records.size, count.rows[0].n);
    }
    await db.query(`insert into matter_events(firm_id,matter_id,title,starts_at)
      select ${firm},${matter},'Court date '||i,now()+i*interval '1 day' from generate_series(1,205) i`);
    const earliest = `select title from matter_events where firm_id=${firm} and matter_id=${matter}
      and status='scheduled' and starts_at>=now()+interval '2 days' order by starts_at,id limit 1`;
    assert.equal((await db.query(earliest)).rows[0].title, "Court date 2");
    await db.query(`insert into matter_parties(firm_id,matter_id,name,role)
      select ${firm},${matter},'Person '||i, case when i<=201 then 'witness' else 'expert' end
      from generate_series(1,205) i`);
    const people = `select id from matter_parties where firm_id=${firm} and matter_id=${matter}
      and role='witness' and name ilike '%PERSON%' order by created_at desc,id desc limit 50 offset $1`;
    const all = new Set();
    for (const offset of [0, 50, 100, 150, 200]) {
      const page = await db.query(people, [offset]);
      assert.equal(page.rowCount, offset === 200 ? 1 : 50);
      for (const person of page.rows) all.add(person.id);
    }
    assert.equal(all.size, 201);
    const personId = [...all][0];
    const change = `update matter_parties set notes='test' where firm_id=${firm} and matter_id=$1 and id=$2`;
    assert.equal((await db.query(change, [target, personId])).rowCount, 1);
    assert.equal(
      (await db.query(change, [[...directory].find((id) => id !== target), personId])).rowCount,
      0,
    );
    const exhibits = await db.query(`insert into matter_evidence_items(firm_id,matter_id,title)
      select ${firm},${matter},'Exhibit '||i from generate_series(1,102) i returning id`);
    const [first, second] = exhibits.rows;
    const findEvidence = `select title from matter_evidence_items where firm_id=${firm}
      and matter_id=${matter} and title ~* $1 order by created_at desc,id desc limit 100 offset $2`;
    assert.equal((await db.query(findEvidence, ["***=exhibit", 100])).rowCount, 2);
    assert.equal((await db.query(findEvidence, ["***=Exhibit .*", 0])).rowCount, 0);
    assert.equal((await db.query(findEvidence, ["***=EXHIBIT 102", 0])).rowCount, 1);
    await db.query(
      `insert into matter_evidence_custody_events(firm_id,matter_id,evidence_id,event_type,occurred_at)
      select ${firm},${matter},$1,'inspected',now() from generate_series(1,501)`,
      [first.id],
    );
    await db.query(
      `insert into matter_evidence_custody_events(firm_id,matter_id,evidence_id,event_type,occurred_at)
      values(${firm},${matter},$1,'received',now()-interval '1 day')`,
      [second.id],
    );
    const handling = `select id,event_type from matter_evidence_custody_events where
      firm_id=${firm} and matter_id=${matter} and evidence_id=$1 order by occurred_at desc,id desc limit 50 offset $2`;
    const seen = new Set();
    for (let offset = 0; offset <= 500; offset += 50) {
      for (const row of (await db.query(handling, [first.id, offset])).rows) seen.add(row.id);
    }
    assert.equal(seen.size, 501);
    assert.equal((await db.query(handling, [second.id, 0])).rows[0].event_type, "received");
    await db.query(`insert into matter_disclosure_items(firm_id,matter_id,title,status,requested_on,due_on)
      select ${firm},${matter},'Request '||i,case when i=101 then 'part_received' else 'requested' end,
       current_date-5,case when i=102 then current_date else current_date-1 end from generate_series(1,102) i`);
    const late = `select id from matter_disclosure_items where firm_id=${firm} and matter_id=${matter}
      and status in ('requested','part_received') and due_on<current_date
      order by due_on,requested_on desc,created_at desc,id desc limit 100 offset $1`;
    assert.equal((await db.query(late, [100])).rowCount, 1);
    await db.query(`select set_matter_access(${firm},${matter},true,'{}')`);
    await login(db, 2);
    assert.deepEqual((await db.query(fees)).rows, []);
    assert.equal((await db.query(findEvidence, ["***=exhibit", 0])).rowCount, 0);
    assert.equal((await db.query(handling, [first.id, 0])).rowCount, 0);
    assert.equal((await db.query(handling, [second.id, 0])).rowCount, 0);
    for (const user of [3, 4]) {
      await db.query("savepoint denied");
      await login(db, user);
      await assert.rejects(db.query(fees), { code: "42501" });
      await db.query("rollback to denied");
    }
    assert.equal((await db.query(late, [0])).rowCount, 0);
    assert.equal((await db.query(people, [0])).rowCount, 0);
    assert.equal((await db.query(change, [target, personId])).rowCount, 0);
    assert.equal((await db.query(focused)).rowCount, 0);
    assert.equal((await db.query(earliest)).rowCount, 0);
    assert.equal((await db.query(`select id from invoices where matter_id=${matter}`)).rowCount, 0);
    assert.ok(!(await pages("matters", `client_id=${client}`, 100)).has(target));
    for (const table of ["tasks", "documents"]) {
      assert.equal(
        (await db.query(`select id from ${table} where matter_id=${matter}`)).rowCount,
        0,
      );
    }
    console.log("Passed matter, invoice, task and document paging and restricted focus");
  } finally {
    await db.query("rollback");
  }
}
