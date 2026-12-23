import assert from "node:assert/strict";

export async function verifyConversion(owner, solicitor) {
  const firm = "md5('firm')::uuid";
  const {
    rows: [{ id }],
  } = await owner.query(
    `insert into enquiries(firm_id,name,pipeline_id,pipeline_stage_id) select firm_id,'New contact',pipeline_id,id from crm_pipeline_stages where firm_id=${firm} and is_entry_stage returning id`,
  );
  const convert = `select convert_enquiry_to_client(${firm},$1,'create',null,$2,null,null,'individual','Advice','Civil') result`;
  await assert.rejects(owner.query(convert, [id, "   "]), /invalid/);
  for (const status of ['not_started', 'in_progress', 'potential_conflict', 'conflict']) {
    await owner.query('update enquiries set conflict_check_status=$2 where id=$1', [id, status]);
    await assert.rejects(owner.query(convert, [id, 'Blocked conversion']), /Clear the conflict check/);
  }
  assert.equal((await owner.query("select id from clients where name='Blocked conversion'")).rowCount, 0);
  await owner.query("update enquiries set conflict_check_status='clear' where id=$1", [id]);
  const calls = await Promise.all([
    owner.query(convert, [id, "New client"]),
    solicitor.query(convert, [id, "New client"]),
  ]);
  const results = calls.map((call) => call.rows[0].result);
  const created = results.find((item) => !item.alreadyLinked);
  const retry = results.find((item) => item.alreadyLinked);
  assert.ok(created?.matterId);
  assert.equal(retry?.clientId, created.clientId);
  const linked = await owner.query(
    `select e.status,m.id from enquiries e join clients c on c.id=e.client_id
    join matters m on m.client_id=c.id where e.id=$1 and e.firm_id=c.firm_id and c.firm_id=m.firm_id`,
    [id],
  );
  assert.deepEqual(linked.rows, [{ status: "converted", id: created.matterId }]);
  assert.equal((await owner.query("select id from clients where name='New client'")).rowCount, 1);
  console.log("Passed concurrent enquiry conversion and matter linkage checks");
}
