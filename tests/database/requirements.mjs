import assert from "node:assert/strict";

export async function verifyRequirements(owner, solicitor, login, restrict, grant, revokeDuring) {
  const firm = "md5('firm')::uuid";
  const matter = "md5('matter')::uuid";
  await login(owner, 1);
  await login(solicitor, 2);

  const created = await solicitor.query(
    `insert into matter_requirements(firm_id,matter_id,title)
     values (${firm},${matter},'Confirm initial client instructions')
     returning id,applicability_state,activation_state,progress_state,resolved_at`,
  );
  const requirement = created.rows[0];
  assert.deepEqual(
    {
      applicability_state: requirement.applicability_state,
      activation_state: requirement.activation_state,
      progress_state: requirement.progress_state,
      resolved_at: requirement.resolved_at,
    },
    { applicability_state: "unassessed", activation_state: "not_triggered", progress_state: "not_started", resolved_at: null },
  );

  const history = async (id) =>
    (await solicitor.query(
      "select event_type,before_state,after_state,actor_id from matter_requirement_history where requirement_id=$1 order by created_at,id",
      [id],
    )).rows;
  const initialHistory = await history(requirement.id);
  assert.equal(initialHistory.length, 1);
  assert.equal(initialHistory[0].event_type, "created");
  assert.equal(initialHistory[0].actor_id, (await solicitor.query("select auth.uid() id")).rows[0].id);
  assert.equal(initialHistory[0].after_state.applicability_state, "unassessed");

  // A requirement only becomes actionable after explicit assessment/activation.
  // A passed expected response time is not itself a deadline.
  await solicitor.query(
    `update matter_requirements
      set applicability_state='applicable',activation_state='active',
          progress_state='waiting',waiting_on='Prosecution',expected_at=now()-interval '2 days',
          timing_sources='{\"expected_at\":\"expected_response\"}'::jsonb,time_zone='Australia/Sydney'
      where id=$1`,
    [requirement.id],
  );
  const waiting = await solicitor.query(
    "select progress_state,expected_at,due_at,follow_up_at from matter_requirements where id=$1",
    [requirement.id],
  );
  assert.equal(waiting.rows[0].progress_state, "waiting");
  assert.equal(waiting.rows[0].due_at, null);
  assert.equal(waiting.rows[0].follow_up_at, null);
  await assert.rejects(
    solicitor.query("update matter_requirements set timing_sources=$2::jsonb where id=$1", [requirement.id, JSON.stringify({ unknown: "lawyer_set" })]),
    { code: "23514" },
  );
  await assert.rejects(
    solicitor.query("update matter_requirements set time_zone='Mars/Olympus_Mons' where id=$1", [requirement.id]),
    /valid IANA time zone/,
  );
  await solicitor.query(
    "update matter_requirements set timing_sources=$2::jsonb where id=$1",
    [requirement.id, JSON.stringify({ due_at: "court_order" })],
  );
  assert.equal(
    (await solicitor.query("select timing_sources->>'due_at' source from matter_requirements where id=$1", [requirement.id])).rows[0].source,
    "court_order",
  );
  await assert.rejects(
    solicitor.query("update matter_requirements set origin='court_order' where id=$1", [requirement.id]),
    /origin and template identity are immutable/,
  );
  assert.equal((await history(requirement.id)).length, 3);

  // Requirements link to existing operational records; they do not duplicate them.
  const task = await solicitor.query(
    `insert into tasks(firm_id,matter_id,title,due_at)
     values(${firm},${matter},'Review disclosure',now()+interval '2 days') returning id`,
  );
  const firstSource = await solicitor.query(
    `insert into matter_requirement_sources(firm_id,matter_id,requirement_id,source_type,source_record_id,source_label)
     values(${firm},${matter},$1,'task',$2,'Review disclosure task') returning id`,
    [requirement.id, task.rows[0].id],
  );
  const detached = await solicitor.query(
    "update matter_requirement_sources set detached_at=now() where id=$1 returning detached_at,detached_by",
    [firstSource.rows[0].id],
  );
  assert.ok(detached.rows[0].detached_at);
  assert.equal(detached.rows[0].detached_by, (await solicitor.query("select auth.uid() id")).rows[0].id);
  assert.equal(
    (await solicitor.query("update matter_requirement_sources set detached_at=now() where id=$1", [firstSource.rows[0].id])).rowCount,
    0,
  );
  await solicitor.query(
    `insert into matter_requirement_sources(firm_id,matter_id,requirement_id,source_type,source_record_id,source_label)
     values(${firm},${matter},$1,'task',$2,'Review disclosure task · corrected link')`,
    [requirement.id, task.rows[0].id],
  );
  const event = await solicitor.query(
    `insert into matter_events(firm_id,matter_id,title,starts_at)
     values(${firm},${matter},'Mention',now()+interval '30 days') returning id`,
  );
  const otherMatter = await owner.query(
    `select id from matters where firm_id=${firm} and title='Advice' order by created_at desc limit 1`,
  );
  assert.equal(otherMatter.rowCount, 1, 'The preceding enquiry-conversion fixture should provide a second matter.');
  const otherEvent = await owner.query(
    `insert into matter_events(firm_id,matter_id,title,starts_at)
     values(${firm},$1,'Other matter mention',now()+interval '35 days') returning id`,
    [otherMatter.rows[0].id],
  );
  await assert.rejects(
    solicitor.query(
      `insert into matter_requirements(firm_id,matter_id,title,origin)
       values(${firm},${matter},'Forged court requirement','court_order')`,
    ),
    { code: "42501" },
  );
  await assert.rejects(
    solicitor.query(
      `insert into matter_requirements(firm_id,matter_id,title,origin,template_key,template_version)
       values(${firm},${matter},'Forged template','firm_template','untrusted.template',1)`,
    ),
    { code: "42501" },
  );
  await owner.query("set role service_role");
  const template = await owner.query(
    `insert into matter_requirements(
      firm_id,matter_id,matter_event_id,title,origin,template_key,template_version,
      applicability_state,activation_state
    ) values (
      ${firm},${matter},$1,'Confirm appearance details','procedural_template',
      'court.confirm-appearance',1,'applicable','active'
    ) returning id`,
    [event.rows[0].id],
  );
  await solicitor.query(
    `insert into matter_requirement_sources(firm_id,matter_id,requirement_id,source_type,source_record_id,source_label)
     values(${firm},${matter},$1,'matter_event',$2,'Mention · upcoming')`,
    [template.rows[0].id, event.rows[0].id],
  );
  await assert.rejects(
    owner.query(
      `insert into matter_requirements(
        firm_id,matter_id,matter_event_id,title,origin
      ) values (${firm},${matter},$1,'Wrong matter event','lawyer')`,
      [otherEvent.rows[0].id],
    ),
    { code: "23503" },
  );
  const matterTemplate = await owner.query(
    `insert into matter_requirements(firm_id,matter_id,title,origin,template_key,template_version)
     values(${firm},${matter},'Opening information','firm_template','matter.opening-info',1) returning id`,
  );
  await assert.rejects(
    owner.query(
      `insert into matter_requirements(firm_id,matter_id,title,origin,template_key,template_version)
       values(${firm},${matter},'Duplicate opening information','firm_template','matter.opening-info',2)`,
    ),
    { code: "23505" },
  );
  await login(owner, 1);
  await assert.rejects(
    owner.query(
      `insert into matter_requirements(
        firm_id,matter_id,matter_event_id,title,origin,template_key,template_version
      ) values (${firm},${matter},$1,'Duplicate','procedural_template','court.confirm-appearance',2)`,
      [event.rows[0].id],
    ),
    { code: "23505" },
  );
  await assert.rejects(
    solicitor.query(
      `insert into matter_requirement_sources(firm_id,matter_id,requirement_id,source_type,source_record_id,source_label)
       values(${firm},${matter},$1,'task',md5('unknown-task')::uuid,'Not a real task')`,
      [requirement.id],
    ),
    { code: "23503" },
  );

  const sourceHistory = await history(requirement.id);
  assert.equal(sourceHistory.filter((item) => item.event_type === "source_linked").length, 2);
  assert.equal(sourceHistory.filter((item) => item.event_type === "source_detached").length, 1);
  assert.equal(
    (await solicitor.query("select source_label from matter_requirement_sources where requirement_id=$1 and detached_at is null", [requirement.id])).rows[0].source_label,
    "Review disclosure task · corrected link",
  );

  await solicitor.query("update matter_requirements set progress_state='completed' where id=$1", [requirement.id]);
  const completed = await solicitor.query("select resolved_at,resolved_by from matter_requirements where id=$1", [requirement.id]);
  assert.ok(completed.rows[0].resolved_at);
  assert.equal(completed.rows[0].resolved_by, (await solicitor.query("select auth.uid() id")).rows[0].id);
  await solicitor.query("update matter_requirements set progress_state='in_progress' where id=$1", [requirement.id]);
  assert.equal((await solicitor.query("select resolved_at from matter_requirements where id=$1", [requirement.id])).rows[0].resolved_at, null);
  await assert.rejects(
    solicitor.query("update matter_requirements set progress_state='dismissed' where id=$1", [requirement.id]),
    { code: "23514" },
  );
  await solicitor.query(
    "update matter_requirements set progress_state='dismissed',resolution_note='Confirmed not relevant to this matter' where id=$1",
    [requirement.id],
  );

  await assert.rejects(
    solicitor.query(
      `insert into matter_requirement_history(firm_id,matter_id,requirement_id,event_type,after_state)
       values(${firm},${matter},$1,'created','{}'::jsonb)`,
      [requirement.id],
    ),
    { code: "42501" },
  );
  await assert.rejects(solicitor.query("delete from matter_requirement_sources where requirement_id=$1", [requirement.id]), { code: "42501" });
  await assert.rejects(solicitor.query("delete from matter_requirements where id=$1", [requirement.id]), { code: "42501" });
  await assert.rejects(
    solicitor.query("update matter_requirements set created_by=md5('1')::uuid where id=$1", [requirement.id]),
    /creation details are immutable/,
  );
  await assert.rejects(
    solicitor.query("update matter_requirement_sources set source_label='Changed' where requirement_id=$1", [requirement.id]),
    { code: "42501" },
  );
  assert.equal((await history(matterTemplate.rows[0].id)).length, 1);
  await assert.rejects(solicitor.query("update matter_requirements set assigned_to=md5('4')::uuid where id=$1", [requirement.id]), /active member/);
  await assert.rejects(solicitor.query("update matter_requirements set assigned_to=md5('3')::uuid where id=$1", [requirement.id]), /active member/);

  // Cross-firm members and suspended members cannot see or mutate this matter.
  await login(owner, 3);
  assert.equal((await owner.query("select count(*)::int n from matter_requirements")).rows[0].n, 0);
  await login(owner, 1);
  await login(solicitor, 4);
  assert.equal((await solicitor.query("select count(*)::int n from matter_requirements")).rows[0].n, 0);
  await assert.rejects(
    solicitor.query(`insert into matter_requirements(firm_id,matter_id,title) values(${firm},${matter},'Suspended write')`),
    { code: "42501" },
  );
  await login(solicitor, 2);

  // The same matter ethical wall applies to requirements, source links and history.
  assert.equal((await solicitor.query("select count(*)::int n from matter_requirements")).rows[0].n, 3);
  await owner.query(restrict);
  assert.equal((await solicitor.query("select count(*)::int n from matter_requirements")).rows[0].n, 0);
  assert.equal((await solicitor.query("select count(*)::int n from matter_requirement_sources")).rows[0].n, 0);
  assert.equal((await solicitor.query("select count(*)::int n from matter_requirement_history")).rows[0].n, 0);
  await assert.rejects(
    solicitor.query(`insert into matter_requirements(firm_id,matter_id,title) values(${firm},${matter},'Restricted write')`),
    { code: "42501" },
  );
  await owner.query(grant);
  assert.equal((await solicitor.query("select count(*)::int n from matter_requirements")).rows[0].n, 3);

  const insert = `insert into matter_requirements(firm_id,matter_id,title)
    values(${firm},${matter},'Revocation race test')`;
  await revokeDuring(insert, [], /access is restricted/);
  console.log("Passed requirement lifecycle, provenance, idempotency, audit and ethical-wall checks");
}
