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
        order by created_at desc,id desc limit $1 offset $2`;
      const first = (await db.query(sql, [size, 0])).rows;
      const second = (await db.query(sql, [size, size])).rows;
      const ids = new Set([...first, ...second].map((r) => r.id));
      assert.equal(first.length, size);
      assert.equal(ids.size, size + second.length);
      return ids;
    };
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
    await db.query(`select set_matter_access(${firm},${matter},true,'{}')`);
    await login(db, 2);
    assert.equal((await db.query(focused)).rowCount, 0);
    assert.equal((await db.query(`select id from invoices where matter_id=${matter}`)).rowCount, 0);
    assert.ok(!(await pages("matters", `client_id=${client}`, 100)).has(target));
    console.log("Passed 103-matter and 202-invoice paging and restricted focus");
  } finally {
    await db.query("rollback");
  }
}
