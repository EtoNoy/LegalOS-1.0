import assert from "node:assert/strict";

export async function verifyRegister(owner, solicitor, restrict, grant, login) {
  const firm = "md5('firm')::uuid";
  let reader = solicitor;
  const page = async (filters = {}, search = "", cursor = null, limit = 100) => {
    const { rows } = await reader.query(
      `select document_register_page(${firm},$1,$2,$3,$4,$5) result`,
      [search, cursor?.createdAt, cursor?.id, limit, filters],
    );
    return rows[0].result;
  };
  const exportRows = async (filters = {}, search = "") =>
    (await reader.query(`select export_document_register(${firm},$1,$2) result`, [search, filters]))
      .rows[0].result;
  assert.equal(
    (
      await owner.query(
        "select has_function_privilege('anon','public.export_document_register(uuid,text,jsonb)','EXECUTE') allowed",
      )
    ).rows[0].allowed,
    false,
  );
  for (const id of [3, 4]) {
    await login(solicitor, id);
    await assert.rejects(page(), /membership/);
    await assert.rejects(exportRows(), { code: "42501" });
  }
  await login(solicitor, 2);
  await assert.rejects(page({ quickView: "invalid" }), { code: "22023" });
  await assert.rejects(page({}, "", null, 101), /page size/);
  await assert.rejects(page({}, "", { createdAt: new Date() }), /cursor/);
  await assert.rejects(page({}, "x".repeat(101)), /too long/);
  const base = await page();
  assert.equal(base.total, 1);
  assert.equal(base.libraryCounts.noFile, 0);
  const [exported] = await exportRows();
  assert.equal(exported.client_name, "Client");
  assert.equal(exported.matter_title, "Matter");
  assert.deepEqual(Object.keys(exported).sort(), [
    "category",
    "client_name",
    "created_at",
    "description",
    "file_size",
    "folder",
    "id",
    "matter_reference",
    "matter_title",
    "name",
    "status",
    "tags",
  ]);
  await owner.query(restrict);
  assert.deepEqual(await exportRows(), []);
  const hidden = await page();
  assert.equal(hidden.total, 0);
  assert.ok(
    Object.values(hidden.libraryCounts).every(
      (value) => value === 0 || (value && Object.keys(value).length === 0),
    ),
  );
  await owner.query(grant);
  await owner.query("begin");
  try {
    await owner.query(`insert into document_folders(id,firm_id,scope,name)
      values(md5('parent')::uuid,${firm},'firm','Parent')`);
    await owner.query(`insert into document_folders(id,firm_id,parent_id,scope,name)
      values(md5('child')::uuid,${firm},md5('parent')::uuid,'firm','Child')`);
    await owner.query(`insert into documents(firm_id,name,status,category,folder_id,created_at)
      select ${firm},'Register ' || n,case when n%2=0 then 'draft' else 'final' end,
      case when n%2=0 then null else 'Advice' end,md5('child')::uuid,
      case when n=1 then now()-interval '100 days' else now() end
      from generate_series(1,1101) n`);
    await owner.query(
      `insert into matters(id,firm_id,title) values(md5('loose')::uuid,${firm},'Unlinked')`,
    );
    await owner.query(
      `insert into documents(firm_id,matter_id,name) values(${firm},md5('loose')::uuid,'Missing client')`,
    );
    // Use the same session inside this rolled-back scale fixture.
    await owner.query("reset role; analyze documents; set role authenticated");
    reader = owner;
    const start = performance.now();
    const first = await page({ quickView: "no-file" }, "Register");
    assert.equal(first.total, 1101);
    assert.equal(first.libraryCounts.all, 1103);
    assert.equal(first.libraryCounts.noFile, 1102);
    assert.equal(first.libraryCounts.final, 551);
    assert.equal(first.libraryCounts.categories.Advice, 551);
    assert.deepEqual(Object.values(first.libraryCounts.folders), [1101]);
    assert.equal(first.libraryCounts.missingClient, 1);
    assert.equal(first.libraryCounts.recent, 1102);
    const ids = new Set();
    let batch = first;
    for (let n = 0; n < 12; n++) {
      assert.ok(batch.records.length <= 100);
      batch.records.forEach((row) => ids.add(row.id));
      if (!batch.nextCursor) break;
      batch = await page({ quickView: "no-file" }, "Register", batch.nextCursor);
      assert.equal(batch.libraryCounts, null);
    }
    assert.equal(batch.nextCursor, null);
    assert.equal(ids.size, 1101);
    const {
      rows: [refs],
    } = await owner.query(
      "select md5('parent')::uuid folder,md5('client')::uuid client,md5('matter')::uuid matter",
    );
    for (const [filters, expected] of [
      [{ folderId: refs.folder }, 1101],
      [{ folderId: refs.folder, days: "7" }, 1100],
      [{ quickView: "review", filingScope: "unlinked" }, 550],
      [{ quickView: "missing-client" }, 1],
      [{ quickView: "orphaned-matter" }, 0],
      [{ quickView: "no-matter" }, 1101],
      [{ quickView: "needs-filing" }, 1103],
      [{ quickView: "uncategorised" }, 552],
      [{ quickView: "unfiled" }, 2],
      [{ quickView: "archived" }, 0],
      [{ categoryGroup: "advice", status: "final" }, 551],
      [{ category: "Advice", filingScope: "client" }, 0],
      [{ matterId: refs.matter, clientId: refs.client }, 1],
    ])
      assert.equal((await page(filters)).total, expected, JSON.stringify(filters));
    assert.equal((await page({}, "%")).total, 0);
    assert.equal((await page({}, "Child")).total, 1101);
    const filtered = await exportRows({ folderId: refs.folder, category: "Advice" }, "Child");
    assert.equal(filtered.length, 551);
    assert.equal(new Set(filtered.map((r) => r.id)).size, 551);
    assert.ok(filtered.every((r) => r.folder === "Parent / Child" && r.status === "final"));
    assert.equal(filtered.at(-1).name, "Register 1");
    assert.deepEqual(await exportRows({}, "%"), []);
    await owner.query("savepoint size_limit");
    await assert.rejects(exportRows(), { code: "54000" });
    await owner.query("rollback to size_limit");
    await owner.query("reset role");
    await owner.query(`update documents set category='Bounded' where name like 'Register %' and
      substring(name from '^Register ([0-9]+)$')::int <= 1000`);
    await owner.query("set role authenticated");
    const atLimit = await exportRows({ category: "Bounded" });
    assert.equal(atLimit.length, 1000);
    assert.equal(new Set(atLimit.map((row) => row.id)).size, 1000);
    assert.equal(atLimit.at(-1).name, "Register 1");
    console.log("Register fixture query time (ms)", Math.round(performance.now() - start));
  } finally {
    await owner.query("rollback");
  }
  console.log("Passed 1,103-row register, keyset, nested folder, count and ethical wall checks");
}
