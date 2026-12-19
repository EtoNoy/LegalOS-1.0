import assert from "node:assert/strict";

// A passing result requires a real lock wait on the first connection. Merely
// scheduling both promises cannot establish the interleaving being tested.
export async function contend(db, second, first, next, values = []) {
  await db.query("begin");
  try {
    const initial = await db.query(first);
    let completed = false;
    const pending = second
      .query(next, values)
      .then(
        (result) => ({ result }),
        (error) => ({ error }),
      )
      .finally(() => {
        completed = true;
      });
    const deadline = Date.now() + 4000;
    while (true) {
      const result = await db.query("select pg_backend_pid() = any(pg_blocking_pids($1)) blocked", [
        second.processID,
      ]);
      if (result.rows[0].blocked) break;
      if (completed) throw new Error("Second write did not wait", { cause: (await pending).error });
      assert.ok(Date.now() < deadline, "Timed out waiting for lock contention");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await db.query("commit");
    return { initial, ...(await pending) };
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}
