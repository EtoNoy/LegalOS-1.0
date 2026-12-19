import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export async function verifyDefiners(db) {
  const expected = JSON.parse(readFileSync(new URL("definers.json", import.meta.url), "utf8"));
  const actual = {};
  const { rows } = await db.query(`
    select p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as signature,
      p.proconfig as settings,
      has_function_privilege('anon', p.oid, 'EXECUTE') as anonymous,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') as member,
      p.prorettype = 'trigger'::regtype as hook
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef
  `);
  const { rows: schemas } = await db.query(`
    select has_schema_privilege('anon', 'public', 'create') as anonymous,
           has_schema_privilege('authenticated', 'public', 'create') as member
  `);
  assert.deepEqual(schemas, [{ anonymous: false, member: false }]);
  for (const row of rows) {
    assert.ok(!row.anonymous || !row.member, row.signature);
    assert.ok(!row.hook || (!row.anonymous && !row.member), row.signature);
    if (row.anonymous || row.signature.endsWith("_calendar_feed_token(uuid)")) {
      assert.deepEqual(row.settings, ['search_path=""'], row.signature);
    }
    assert.equal(row.settings?.length, 1, row.signature);
    assert.ok(
      ['search_path=""', "search_path=pg_catalog, public, pg_temp"].includes(row.settings[0]),
      row.signature,
    );
    const scope = row.anonymous
      ? "anon"
      : row.member
        ? "authenticated"
        : row.hook
          ? "trigger"
          : "internal";
    (actual[scope] ??= []).push(row.signature);
  }
  for (const signatures of Object.values(actual)) signatures.sort();
  assert.deepEqual(actual, expected);
  console.log("Passed", rows.length, "SECURITY DEFINER signatures, API grants and search paths");
}
