import assert from "node:assert/strict";

export async function verifyRequirementTemplates(owner, solicitor, login, restrict, grant, revokeDuring) {
  await login(owner, 1);
  const ids = (await owner.query("select md5('firm')::uuid firm, md5('matter')::uuid matter, md5('other')::uuid other_firm")).rows[0];
  const firm = ids.firm;
  const matter = ids.matter;
  const otherFirm = ids.other_firm;
  const firstItems = [
    { key: "confirm-instructions", title: "Confirm client instructions", description: "Confirm the client's current instructions.", category: "Client" },
    { key: "review-material", title: "Review available material", description: "Review the material currently available.", category: "Disclosure" },
  ];

  await assert.rejects(
    owner.query(
      "select create_firm_requirement_template($1,'invalid key','Bad template',null,'NSW',null,null,'Mention',null,$2::jsonb)",
      [firm, JSON.stringify(firstItems)],
    ),
    /template_key_format|violates check constraint/,
  );
  await assert.rejects(
    owner.query(
      "select create_firm_requirement_template($1,'duplicate-items','Bad items',null,'NSW',null,null,'Mention',null,$2::jsonb)",
      [firm, JSON.stringify([{ key: "same", title: "First" }, { key: "same", title: "Second" }])],
    ),
    /unique within a version/,
  );

  const created = await owner.query(
    "select public.create_firm_requirement_template($1,'local-court-mention','Local Court mention preparation'," +
      "'Firm workflow starting point for a mention. Assess each item for this matter.'," +
      "'NSW','Local Court','Criminal','Mention','Pre-hearing',$2::jsonb) as id",
    [firm, JSON.stringify(firstItems)],
  );
  const templateId = created.rows[0].id;
  assert.ok(templateId);

  await login(solicitor, 2);
  assert.equal(
    (await solicitor.query("select count(*)::int n from firm_requirement_templates where id=$1", [templateId])).rows[0].n,
    1,
  );
  assert.equal(
    (await solicitor.query("select count(*)::int n from firm_requirement_template_versions where template_id=$1", [templateId])).rows[0].n,
    0,
    "Solicitors should not see unpublished drafts.",
  );
  await assert.rejects(
    solicitor.query(
      "select create_firm_requirement_template($1,'solicitor-template','Not allowed',null,'NSW',null,null,'Mention',null,$2::jsonb)",
      [firm, JSON.stringify(firstItems)],
    ),
    /Only active firm owners/,
  );
  await assert.rejects(
    solicitor.query("select publish_firm_requirement_template_version($1,$2,1)", [firm, templateId]),
    /Only active firm owners/,
  );

  await login(owner, 1);
  await owner.query("select publish_firm_requirement_template_version($1,$2,1)", [firm, templateId]);
  await login(solicitor, 2);
  assert.equal(
    (await solicitor.query("select count(*)::int n from firm_requirement_template_versions where template_id=$1 and status='published'", [templateId])).rows[0].n,
    1,
  );

  const event = await solicitor.query(
    "insert into matter_events(firm_id,matter_id,title,starts_at) values($1,$2,'Mention',now()+interval '21 days') returning id",
    [firm, matter],
  );
  const eventId = event.rows[0].id;
  const wrongAppearance = await solicitor.query(
    "insert into matter_events(firm_id,matter_id,kind,title,starts_at) values($1,$2,'hearing','Defended hearing',now()+interval '60 days') returning id",
    [firm, matter],
  );
  const apply = "select apply_firm_requirement_template_version($1,$2,$3,$4,$5) result";
  await assert.rejects(
    solicitor.query(apply, [firm, matter, wrongAppearance.rows[0].id, templateId, 1]),
    { code: '23514' },
  );
  assert.equal(
    (await solicitor.query("select count(*)::int n from matter_requirements where matter_event_id=$1", [wrongAppearance.rows[0].id])).rows[0].n,
    0,
    "A mismatched appearance type must roll back all generated requirements.",
  );
  const firstApply = (await solicitor.query(apply, [firm, matter, eventId, templateId, 1])).rows[0].result;
  assert.equal(firstApply.inserted_count, 2);
  assert.equal(firstApply.already_present_count, 0);
  assert.equal(firstApply.template_version, 1);
  assert.deepEqual(firstApply.changed_existing, []);
  assert.deepEqual(firstApply.removed_existing, []);

  const firstRows = await solicitor.query(
    "select title,template_key,template_version,origin,applicability_state,activation_state,progress_state from matter_requirements where matter_event_id=$1 order by template_key",
    [eventId],
  );
  assert.deepEqual(firstRows.rows.map(row => ({
    title: row.title, template_key: row.template_key, template_version: row.template_version,
    origin: row.origin, applicability_state: row.applicability_state,
    activation_state: row.activation_state, progress_state: row.progress_state,
  })), [
    { title: "Confirm client instructions", template_key: "local-court-mention.confirm-instructions", template_version: 1, origin: "firm_template", applicability_state: "unassessed", activation_state: "not_triggered", progress_state: "not_started" },
    { title: "Review available material", template_key: "local-court-mention.review-material", template_version: 1, origin: "firm_template", applicability_state: "unassessed", activation_state: "not_triggered", progress_state: "not_started" },
  ]);

  const repeated = (await solicitor.query(apply, [firm, matter, eventId, templateId, 1])).rows[0].result;
  assert.equal(repeated.inserted_count, 0);
  assert.equal(repeated.already_present_count, 2);
  assert.equal((await solicitor.query("select count(*)::int n from matter_requirements where matter_event_id=$1", [eventId])).rows[0].n, 2);
  assert.equal((await solicitor.query("select count(*)::int n from firm_requirement_template_applications where template_id=$1 and matter_event_id=$2", [templateId, eventId])).rows[0].n, 1);

  await login(owner, 1);
  const secondItems = [
    { key: "confirm-instructions", title: "Confirm updated client instructions", description: "Reconfirm the client's instructions before the appearance.", category: "Client" },
    { key: "prepare-appearance-note", title: "Prepare appearance note", description: "Prepare a concise note for the appearance.", category: "Court" },
  ];
  const version = await owner.query(
    "select create_firm_requirement_template_version($1,$2,$3::jsonb) version",
    [firm, templateId, JSON.stringify(secondItems)],
  );
  assert.equal(version.rows[0].version, 2);
  await assert.rejects(
    owner.query(
      "insert into firm_requirement_template_versions(firm_id,template_id,version,items) values($1,$2,3,$3::jsonb)",
      [firm, templateId, JSON.stringify(secondItems)],
    ),
    { code: "42501" },
  );
  const revisedDraftItems = secondItems.map(item => item.key === "prepare-appearance-note"
    ? { ...item, description: "Prepare and review a concise note for the appearance." }
    : item);
  await owner.query(
    "select update_firm_requirement_template_draft($1,$2,2,$3::jsonb)",
    [firm, templateId, JSON.stringify(revisedDraftItems)],
  );
  await login(solicitor, 2);
  assert.equal(
    (await solicitor.query("select count(*)::int n from firm_requirement_template_versions where template_id=$1", [templateId])).rows[0].n,
    1,
    "Unpublished drafts are not visible to ordinary firm members.",
  );
  await login(owner, 1);
  await owner.query("select publish_firm_requirement_template_version($1,$2,2)", [firm, templateId]);
  await assert.rejects(
    owner.query(
      "update firm_requirement_template_versions set items=$2::jsonb where template_id=$1 and version=1",
      [templateId, JSON.stringify(secondItems)],
    ),
    { code: "42501" },
  );

  await login(solicitor, 2);
  const reconciled = (await solicitor.query(apply, [firm, matter, eventId, templateId, 2])).rows[0].result;
  assert.equal(reconciled.inserted_count, 1);
  assert.equal(reconciled.already_present_count, 1);
  assert.equal(reconciled.changed_existing.length, 1);
  assert.equal(reconciled.changed_existing[0].template_key, "local-court-mention.confirm-instructions");
  assert.equal(reconciled.removed_existing.length, 1);
  assert.equal(reconciled.removed_existing[0].template_key, "local-court-mention.review-material");

  const preserved = await solicitor.query(
    "select title,template_version,progress_state from matter_requirements where matter_event_id=$1 and template_key='local-court-mention.confirm-instructions'",
    [eventId],
  );
  assert.deepEqual(preserved.rows, [{ title: "Confirm client instructions", template_version: 1, progress_state: "not_started" }]);
  assert.equal(
    (await solicitor.query("select count(*)::int n from matter_requirements where matter_event_id=$1 and template_key='local-court-mention.review-material'", [eventId])).rows[0].n,
    1,
    "Removed template items are retained for lawyer review, not deleted.",
  );
  assert.equal(
    (await solicitor.query("select count(*)::int n from matter_requirements where matter_event_id=$1 and template_key='local-court-mention.prepare-appearance-note' and applicability_state='unassessed' and activation_state='not_triggered'", [eventId])).rows[0].n,
    1,
  );

  const review = "select review_matter_requirement_template_item($1,$2,$3,$4,$5) result";
  const changedRequirementId = reconciled.changed_existing[0].requirement_id;
  const removedRequirementId = reconciled.removed_existing[0].requirement_id;
  const updatedDecision = (await solicitor.query(review, [firm, matter, changedRequirementId, 2, "updated_to_template"])).rows[0].result;
  assert.equal(updatedDecision.title, "Confirm updated client instructions");
  assert.equal(updatedDecision.template_reviewed_version, 2);
  assert.equal(updatedDecision.template_review_decision, "updated_to_template");
  assert.equal(updatedDecision.template_reviewed_by, (await solicitor.query("select auth.uid() id")).rows[0].id);
  const removedDecision = (await solicitor.query(review, [firm, matter, removedRequirementId, 2, "marked_not_applicable"])).rows[0].result;
  assert.equal(removedDecision.applicability_state, "not_applicable");
  assert.equal(removedDecision.template_review_decision, "marked_not_applicable");
  await assert.rejects(
    solicitor.query("update matter_requirements set template_reviewed_version=3 where id=$1", [changedRequirementId]),
    { code: "42501" },
  );
  const reviewHistory = await solicitor.query(
    "select after_state->>'template_review_decision' decision,after_state->>'template_reviewed_version' version from matter_requirement_history where requirement_id=$1 order by created_at desc,id desc limit 1",
    [changedRequirementId],
  );
  assert.deepEqual(reviewHistory.rows[0], { decision: "updated_to_template", version: "2" });

  const repeatedVersion = (await solicitor.query(apply, [firm, matter, eventId, templateId, 2])).rows[0].result;
  assert.equal(repeatedVersion.inserted_count, 0);
  assert.equal(repeatedVersion.already_present_count, 2);
  assert.equal(repeatedVersion.changed_existing.length, 0);
  assert.equal(repeatedVersion.removed_existing.length, 0);
  assert.equal((await solicitor.query("select count(*)::int n from firm_requirement_template_applications where template_id=$1 and matter_event_id=$2", [templateId, eventId])).rows[0].n, 2);

  await login(owner, 1);
  const thirdItems = [
    { key: "confirm-instructions", title: "Confirm final client instructions", description: "Confirm the final instructions before the appearance.", category: "Client" },
    { key: "review-material", title: "Review available material again", description: "Review the updated material available for the appearance.", category: "Disclosure" },
    { key: "confirm-court-listing", title: "Confirm court listing details", description: "Check the listing details and courtroom.", category: "Court" },
  ];
  const thirdVersion = await owner.query(
    "select create_firm_requirement_template_version($1,$2,$3::jsonb) version",
    [firm, templateId, JSON.stringify(thirdItems)],
  );
  assert.equal(thirdVersion.rows[0].version, 3);
  await owner.query("select publish_firm_requirement_template_version($1,$2,3)", [firm, templateId]);
  await login(solicitor, 2);
  const thirdApply = (await solicitor.query(apply, [firm, matter, eventId, templateId, 3])).rows[0].result;
  assert.equal(thirdApply.inserted_count, 1);
  assert.equal(thirdApply.changed_existing.length, 2);
  assert.equal(thirdApply.removed_existing.length, 1);

  const keepCurrentId = thirdApply.changed_existing.find(item => item.template_key === "local-court-mention.confirm-instructions").requirement_id;
  const updateAgainId = thirdApply.changed_existing.find(item => item.template_key === "local-court-mention.review-material").requirement_id;
  const removedAgainId = thirdApply.removed_existing[0].requirement_id;
  const keptCurrent = (await solicitor.query(review, [firm, matter, keepCurrentId, 3, "kept_current"])).rows[0].result;
  assert.equal(keptCurrent.title, "Confirm updated client instructions");
  assert.equal(keptCurrent.template_review_decision, "kept_current");
  const updatedAgain = (await solicitor.query(review, [firm, matter, updateAgainId, 3, "updated_to_template"])).rows[0].result;
  assert.equal(updatedAgain.title, "Review available material again");
  assert.equal(updatedAgain.applicability_state, "not_applicable", "Updating template wording must not reactivate a lawyer-marked not-applicable item.");
  const retainedRemoved = (await solicitor.query(review, [firm, matter, removedAgainId, 3, "retained_removed"])).rows[0].result;
  assert.equal(retainedRemoved.template_review_decision, "retained_removed");
  const finalApply = (await solicitor.query(apply, [firm, matter, eventId, templateId, 3])).rows[0].result;
  assert.equal(finalApply.changed_existing.length, 0);
  assert.equal(finalApply.removed_existing.length, 0);
  assert.equal((await solicitor.query("select count(*)::int n from firm_requirement_template_applications where template_id=$1 and matter_event_id=$2", [templateId, eventId])).rows[0].n, 3);

  await login(owner, 1);
  await assert.rejects(
    owner.query("select apply_firm_requirement_template_version($1,$2,$3,$4,2)", [otherFirm, matter, eventId, templateId]),
    /active owner or solicitor|access is restricted|not found/i,
  );
  await assert.rejects(
    owner.query("select create_firm_requirement_template_version($1,$2,$3::jsonb)", [firm, templateId, JSON.stringify([])]),
    /between 1 and 50 items|violates check constraint/,
  );

  await login(solicitor, 2);
  await revokeDuring(
    "select apply_firm_requirement_template_version($1,$2,$3,$4,2)",
    [firm, matter, eventId, templateId],
    /access is restricted|Matter not found or access is restricted/,
  );
  await login(owner, 1);
  assert.equal(
    (await owner.query("select count(*)::int n from firm_requirement_template_applications where template_id=$1", [templateId])).rows[0].n,
    3,
  );

  await login(owner, 1);
  await owner.query("select set_matter_access($1,$2,true,'{}'::uuid[])", [firm, matter]);
  await login(solicitor, 2);
  assert.equal(
    (await solicitor.query("select count(*)::int n from firm_requirement_template_applications where template_id=$1", [templateId])).rows[0].n,
    0,
    "Application history follows the matter ethical wall.",
  );
  await login(owner, 1);
  await owner.query("select set_matter_access($1,$2,true,array[md5('2')::uuid])", [firm, matter]);
  console.log("Passed firm template ownership, immutable versions, idempotent application, safe reconciliation and ethical-wall checks");
}
