import assert from "node:assert/strict";

const firm = "md5('firm')::uuid";
const matter = "md5('matter')::uuid";
const consume = `select public.consume_matter_ai_generation_slot(${firm}, ${matter}) as allowed`;

async function runBurst(client) {
  await client.query("begin");
  try {
    await client.query("set local statement_timeout = '15s'");
    const results = [];
    for (let index = 0; index < 6; index += 1) {
      const result = await client.query(consume);
      results.push(result.rows[0].allowed);
    }
    await client.query("commit");
    return results;
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}

export async function verifyAiRateLimit(db, second, login) {
  // Add a third synthetic solicitor to exercise the shared firm cap.
  await db.query("reset role");
  await db.query(
    "insert into auth.users(id, email) values (md5('5')::uuid, 'ai-rate-limit-5@example.invalid')",
  );
  await db.query(
    "insert into firm_memberships(firm_id, user_id, role, status) values (md5('firm')::uuid, md5('5')::uuid, 'solicitor', 'active')",
  );
  await login(db, 1);
  await db.query(
    "select set_matter_access(md5('firm')::uuid, md5('matter')::uuid, true, array[md5('2')::uuid, md5('5')::uuid])",
  );

  await db.query("reset role");
  await db.query(
    "truncate table private.matter_ai_actor_rate_windows, private.matter_ai_firm_rate_windows",
  );
  await login(db, 2);
  await login(second, 2);

  // Two concurrent sessions for the same actor must share one atomic allowance.
  const [left, right] = await Promise.all([runBurst(db), runBurst(second)]);
  const outcomes = [...left, ...right];
  assert.equal(outcomes.filter(Boolean).length, 10);
  assert.equal(outcomes.filter((allowed) => !allowed).length, 2);

  // A denied actor request must not consume the shared firm allowance.
  await db.query("reset role");
  const counters = await db.query(
    "select a.request_count as actor_count, f.request_count as firm_count from private.matter_ai_actor_rate_windows a join private.matter_ai_firm_rate_windows f using (firm_id) where a.firm_id = md5('firm')::uuid and a.actor_id = md5('2')::uuid",
  );
  assert.equal(counters.rows[0].actor_count, 11);
  assert.equal(counters.rows[0].firm_count, 10);

  // A second authorised actor has an independent actor window.
  await login(db, 1);
  const ownerSlot = await db.query(consume);
  assert.equal(ownerSlot.rows[0].allowed, true);

  // A different firm's owner and a suspended member cannot consume a slot.
  await login(db, 3);
  await assert.rejects(db.query(consume), { code: "P0001" });
  await login(db, 4);
  await assert.rejects(db.query(consume), { code: "P0001" });

  // Reset the counters, then prove the shared firm ceiling is independent of actor ceilings.
  await db.query("reset role");
  await db.query(
    "truncate table private.matter_ai_actor_rate_windows, private.matter_ai_firm_rate_windows",
  );
  for (const actor of [1, 2]) {
    await login(db, actor);
    for (let index = 0; index < 10; index += 1) {
      const result = await db.query(consume);
      assert.equal(result.rows[0].allowed, true);
    }
  }
  await login(db, 5);
  for (let index = 0; index < 5; index += 1) {
    const result = await db.query(consume);
    assert.equal(result.rows[0].allowed, true);
  }
  const firmLimited = await db.query(consume);
  assert.equal(firmLimited.rows[0].allowed, false);

  // The 60-second window resets after expiry.
  await db.query("reset role");
  await db.query(
    "update private.matter_ai_actor_rate_windows set window_started_at = clock_timestamp() - interval '2 minutes' where firm_id = md5('firm')::uuid and actor_id = md5('5')::uuid",
  );
  await db.query(
    "update private.matter_ai_firm_rate_windows set window_started_at = clock_timestamp() - interval '2 minutes' where firm_id = md5('firm')::uuid",
  );
  await login(db, 5);
  const resetSlot = await db.query(consume);
  assert.equal(resetSlot.rows[0].allowed, true);

  process.stdout.write("Passed distributed matter AI actor and firm rate limits.\n");
}
