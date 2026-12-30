import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { askActions, type Decision, type Receipt } from "@/lib/legalos/ai/actions.functions";
import { deadlineInstant } from "@/lib/legalos/scheduling";
import { suggestedSteps } from "@/lib/legalos/ai/day-plan";
import { Button } from "@/components/ui/button";

export default function ActionPlan({
  firmId,
  matterId,
  name,
  prompt,
  suggested,
  zone,
  back,
}: {
  firmId: string;
  matterId: string;
  name: string;
  prompt: string;
  suggested?: string[] | undefined;
  zone: string;
  back: () => void;
}) {
  const call = useServerFn(askActions);
  const client = useQueryClient();
  const [steps, edit] = useState(() =>
    (suggested ?? suggestedSteps(prompt)).map((title) => ({ title, time: "" })),
  );
  const [proposal, setProposal] = useState<Decision>();
  const [retry, setRetry] = useState<Decision>();
  const [done, finish] = useState<Decision>();
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [rows, load] = useState<Receipt[]>();
  const [unavailable, offline] = useState(false);
  const [revision, refresh] = useState(0);
  const lock = useRef(false);
  const format = (iso: string) =>
    new Date(iso).toLocaleString("en-AU", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: zone,
    });
  useEffect(() => {
    const controller = new AbortController();
    load(undefined);
    offline(false);
    void call({ data: { firmId, matterId }, signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) load(result.rows);
      })
      .catch(() => {
        if (!controller.signal.aborted) offline(true);
      });
    return () => controller.abort();
  }, [call, firmId, matterId, done, revision]);
  function review() {
    try {
      const items = steps.map((s) => ({
        title: s.title.trim(),
        due_at: deadlineInstant(s.time, zone),
      }));
      if (items.some((s) => !s.title || !s.due_at || Date.parse(s.due_at) <= Date.now()))
        throw Error("Enter a title and future deadline for every task.");
      if (new Set(items.map((s) => s.title.toLowerCase())).size !== items.length)
        throw Error("Give each task a distinct title.");
      setProposal({ request: crypto.randomUUID(), approve: false, steps: items });
      fail("");
    } catch (e) {
      fail(e instanceof Error ? e.message : "Check the steps.");
    }
  }
  async function decide(d: Decision) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    fail("");
    try {
      await call({ data: { firmId, matterId, decision: d } });
      finish(d);
      setRetry(undefined);
      if (d.approve) void client.invalidateQueries({ queryKey: ["firm", firmId] });
    } catch {
      setRetry(d);
      fail(
        "Decision unconfirmed. Check access and recent decisions before starting another plan. Retrying uses the same request.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="ask-matter space-y-4 text-sm [overflow-wrap:anywhere]">
      <Button variant="outline" disabled={busy} onClick={back}>
        Back to search
      </Button>
      <h3 className="text-lg font-semibold">Action plan · {name}</h3>
      <p>
        Tasks assigned to you · {zone}. People with matter access may see these tasks. Decisions and
        task details are recorded. No client messages are sent.
      </p>
      {done ? (
        <p role="status">
          {done.approve
            ? done.steps.length + " tasks created and assigned to you."
            : "Declined. No tasks created."}
        </p>
      ) : proposal ? (
        <>
          <h4 className="font-semibold">Review all {proposal.steps.length} tasks</h4>
          {proposal.steps.map((s, i) => (
            <p key={i}>
              {i + 1}. {s.title}
              <br />
              {format(s.due_at)}
            </p>
          ))}
          <div className="flex flex-wrap gap-2">
            {retry ? (
              <Button disabled={busy} onClick={() => void decide(retry)}>
                Retry same decision
              </Button>
            ) : (
              <>
                <Button disabled={busy} onClick={() => void decide({ ...proposal, approve: true })}>
                  Approve and create tasks
                </Button>
                <Button disabled={busy} variant="outline" onClick={() => void decide(proposal)}>
                  Decline and record
                </Button>
                <Button disabled={busy} variant="ghost" onClick={() => setProposal(undefined)}>
                  Edit steps
                </Button>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          <p>
            {suggested
              ? "Suggested checklist from the briefing checks."
              : "Suggested checklist based on your search."}{" "}
            Verify each deadline against the matter file.
          </p>
          {steps.map((s, i) => (
            <div key={i} className="space-y-2 rounded-xl border p-3">
              <label className="block">
                Task {i + 1}
                <input
                  className="block w-full rounded border bg-background p-2"
                  maxLength={200}
                  value={s.title}
                  onChange={(e) =>
                    edit(steps.map((t, j) => (i === j ? { ...t, title: e.target.value } : t)))
                  }
                />
              </label>
              <label className="block">
                Deadline {i + 1}
                <input
                  type="datetime-local"
                  className="block min-w-0 w-full rounded border bg-background p-2"
                  value={s.time}
                  onChange={(e) =>
                    edit(steps.map((t, j) => (i === j ? { ...t, time: e.target.value } : t)))
                  }
                />
              </label>
              {steps.length > 2 && (
                <button className="underline" onClick={() => edit(steps.filter((_, j) => i !== j))}>
                  Remove step {i + 1}
                </button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {steps.length < 5 && (
              <Button variant="outline" onClick={() => edit([...steps, { title: "", time: "" }])}>
                Add step
              </Button>
            )}
            <Button onClick={review}>Review plan</Button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">Your recent decisions · latest 20</h4>
        <button className="underline" disabled={busy} onClick={() => refresh((v) => v + 1)}>
          Refresh decisions
        </button>
      </div>
      {retry && <small>Check receipt {retry.request}</small>}
      {unavailable
        ? "History unavailable."
        : !rows
          ? "Loading…"
          : !rows.length
            ? "No decisions yet."
            : rows.map((row) => (
                <details key={row.request_id}>
                  <summary>
                    {row.approved ? "Approved" : "Declined"} · {format(row.decided_at)} ·{" "}
                    {row.task_ids.length} tasks created
                  </summary>
                  {row.steps.map((s, i) => (
                    <p key={i}>
                      {s.title} · {format(s.due_at)}
                    </p>
                  ))}
                  <small>Receipt {row.request_id}</small>
                </details>
              ))}
    </div>
  );
}
