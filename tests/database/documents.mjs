import assert from "node:assert/strict";

export async function verifyDocuments(owner, solicitor, restrict, grant, revokeDuring) {
  const firm = "md5('firm')::uuid";
  const initial = `select create_document_with_initial_version(${firm},'Advice','Letters','draft',
    null,md5('matter')::uuid,null,128,null,'{}','application/pdf',$1) result`;
  await revokeDuring(initial, ["letter.pdf"], /do not have access/);
  const badNames = ["letter.csv", "letter", "pdf", "letter.", ".pdf", "...pdf", "   .pdf"];
  const existing = (await owner.query("select count(*) n from documents")).rows;
  for (const name of badNames) await assert.rejects(solicitor.query(initial, [name]), /extension/);
  assert.deepEqual((await owner.query("select count(*) n from documents")).rows, existing);
  const {
    rows: [{ result: doc }],
  } = await solicitor.query(initial, ["letter.final.pdf"]);
  const finalize = `select status from finalize_document_version(${firm},$1)`;
  async function insertObject(client, storagePath) {
    await client.query("begin");
    try {
      await client.query("select set_config('storage.operation','storage.object.upload',true)");
      await client.query(
        "insert into storage.objects(bucket_id,name) values ('legal-documents',$1)",
        [storagePath],
      );
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
  }
  const visible = "select name from storage.objects where name=$1";
  await assert.rejects(solicitor.query(finalize, [doc.version_id]), /not present/);
  await assert.rejects(insertObject(owner, doc.storage_path), { code: "42501" });
  await insertObject(solicitor, doc.storage_path);
  assert.equal((await solicitor.query(visible, [doc.storage_path])).rowCount, 0);
  await assert.rejects(solicitor.query(finalize, [doc.version_id]), /checksum must be recorded/);
  assert.equal(
    (await owner.query("select status from document_versions where id=$1", [doc.version_id])).rows[0].status,
    "uploading",
  );
  const checksum = `select record_document_version_checksum(${firm},$1,repeat('a',64))`;
  await revokeDuring(checksum, [doc.version_id], /restricted/);
  assert.equal(
    (
      await owner.query("select content_sha256 from document_versions where id=$1", [
        doc.version_id,
      ])
    ).rows[0].content_sha256,
    null,
  );
  await solicitor.query(checksum, [doc.version_id]);
  await revokeDuring(finalize, [doc.version_id], /restricted/);
  assert.equal(
    (await owner.query("select status from document_versions where id=$1", [doc.version_id]))
      .rows[0].status,
    "uploading",
  );
  // The register can match a related name even if no local picker has loaded it.
  const search = async (term, cursor) => {
    const response = await solicitor.query(
      `select search_firm_documents(${firm},$1,$2,$3,1) page`,
      [term, cursor?.createdAt, cursor?.id],
    );
    return response.rows[0].page;
  };
  const first = await search("Matter");
  assert.equal(first.total, 2);
  assert.equal(first.records.length, 1);
  const next = await search("Matter", first.nextCursor);
  assert.equal(next.nextCursor, null);
  assert.notEqual(first.records[0].id, next.records[0].id);
  assert.equal((await search("%")).total, 0);
  await owner.query(restrict);
  assert.equal((await search("Matter")).total, 0);
  await assert.rejects(solicitor.query(finalize, [doc.version_id]), /restricted/);
  await owner.query(grant);
  assert.equal((await solicitor.query(finalize, [doc.version_id])).rows[0].status, "available");
  assert.equal((await owner.query(visible, [doc.storage_path])).rowCount, 1);
  const append = `select id,storage_path from create_document_version(${firm},$1,'advice.pdf','application/pdf',128)`;
  for (const name of badNames) {
    await assert.rejects(
      solicitor.query(append.replace("'advice.pdf'", "$2"), [doc.id, name]),
      /extension/,
    );
  }
  assert.equal(
    (await owner.query("select id from document_versions where document_id=$1", [doc.id])).rowCount,
    1,
  );
  await revokeDuring(append, [doc.id], /do not have access/);
  const pending = (await solicitor.query(append, [doc.id])).rows[0];
  await insertObject(solicitor, pending.storage_path);
  await revokeDuring(
    `select fail_document_version(${firm},$1)`,
    [pending.id],
    /no longer have access/,
  );
  await solicitor.query(`select fail_document_version(${firm},$1)`, [pending.id]);
  assert.equal((await solicitor.query(visible, [pending.storage_path])).rowCount, 0);
  const cleanup = `select complete_failed_document_version_cleanup(${firm},$1) cleaned`;
  await assert.rejects(solicitor.query(cleanup, [pending.id]), /still exists/);
  // Simulate the storage service deleting the object metadata, not an API user.
  await owner.query("reset role");
  try {
    assert.equal(
      (await owner.query("delete from storage.objects where name=$1", [pending.storage_path]))
        .rowCount,
      1,
    );
  } finally {
    await owner.query("set role authenticated");
  }
  for (let i = 0; i < 2; i++)
    assert.equal((await solicitor.query(cleanup, [pending.id])).rows[0].cleaned, true);
  const audit = await solicitor.query(
    "select id from document_activity where version_id=$1 and action='failed_file_removed'",
    [pending.id],
  );
  assert.equal(audit.rowCount, 1);
  assert.equal(
    (await solicitor.query("select current_version_id from documents where id=$1", [doc.id]))
      .rows[0].current_version_id,
    doc.version_id,
  );
  console.log("Passed upload, revocation, finalization, failure recovery and cleanup audit checks");
}
