import { useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { listRevisions, recordRevision } from "@/lib/legalos/cost-revisions.functions";
import { restorePlan, revisionScope, type CostPlan } from "@/lib/legalos/cost-revisions";
import { phaseFee } from "@/lib/legalos/cost-review";
import { formatBillingAmount } from "@/lib/legalos/billing-decimal";
import { ProfilePages } from "./profile-pages";
type Row = Awaited<ReturnType<typeof listRevisions>>["rows"][number];
type Props = {
  firmId: string;
  matterId: string;
  clientId: string;
  currency: string;
  plan: CostPlan | null;
  billed: number;
  restore: (value: ReturnType<typeof restorePlan>) => void;
};
export function EstimateInbox({ firmId }: { firmId: string }) {
  const [open, toggle] = useState(false);
  return (
    <section className="my-3 rounded-md border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Pending cost estimates</h2>
        <Button variant="outline" aria-expanded={open} onClick={() => toggle(!open)}>
          {open ? "Close queue" : "Review submissions"}
        </Button>
      </div>
      {open && <Register firmId={firmId} />}
    </section>
  );
}
export function EstimateHistory(props: Props) {
  const [open, toggle] = useState(false);
  return (
    <section className="space-y-2">
      <Button variant="outline" aria-expanded={open} onClick={() => toggle(!open)}>
        {open ? "Close version history" : "Save or review estimate versions"}
      </Button>
      {open && <Register firmId={props.firmId} editor={props} />}
    </section>
  );
}
function Register({ firmId, editor }: { firmId: string; editor?: Props }) {
  const load = useServerFn(listRevisions);
  const cache = useQueryClient();
  const [offset, page] = useState(0),
    [message, say] = useState(""),
    [age, setAge] = useState<"0" | "2" | "7" | "14">("0"),
    [currency, setCurrency] = useState<"" | "AUD" | "GBP" | "USD" | "NZD">(""),
    [mine, setMine] = useState(false);
  const scope = editor
    ? revisionScope.parse({
        firmId,
        matterId: editor.matterId,
        clientId: editor.clientId,
        currency: editor.currency,
      })
    : { firmId, pending: true as const, excludeMine: mine, offset, age, currency };
  const query = useQuery({
    queryKey: ["firm", firmId, "cost-versions", scope],
    queryFn: ({ signal }) => load({ data: scope, signal }),
    gcTime: 0,
    retry: false,
    staleTime: 0,
  });
  function refresh(text: string) {
    say(text);
    page(0);
    void cache.invalidateQueries({ queryKey: ["firm", firmId, "cost-versions"] });
  }
  if (query.isError)
    return (
      <p role="alert">
        Review unavailable. Check access and retry.{" "}
        <Button onClick={() => query.refetch()}>Retry</Button>
      </p>
    );
  if (query.isPending || query.isFetching) return <p role="status">Checking submissions…</p>;
  const all = query.data.rows;
  const latest = editor ? all[0] : undefined;
  const approved = all.find((r) => r.status === "approved");
  const rows = editor ? all.slice(offset, offset + 10) : all;
  const pending = latest?.status === "pending";
  return (
    <div className="mt-3 space-y-3 rounded-md border p-3">
      <p>
        Internal review only. Approval does not record client consent, send a notice or authorise
        billing.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => refresh("")}>
          Refresh versions
        </Button>
        {!editor && (
          <>
            <label>
              Waiting time{" "}
              <select
                className="rounded border bg-background p-1"
                value={age}
                onChange={(e) => {
                  setAge(e.target.value as typeof age);
                  page(0);
                  say("");
                }}
              >
                <option value="0">Any age</option>
                {[2, 7, 14].map((n) => (
                  <option key={n} value={n}>
                    At least {n} days
                  </option>
                ))}
              </select>
            </label>
            <label>
              Currency{" "}
              <select
                className="rounded border bg-background p-1"
                value={currency}
                onChange={(e) => {
                  setCurrency(e.target.value as typeof currency);
                  page(0);
                  say("");
                }}
              >
                <option value="">All currencies</option>
                {revisionScope.shape.currency.options.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={mine}
                onChange={(e) => {
                  setMine(e.target.checked);
                  page(0);
                }}
              />{" "}
              Exclude my submissions
            </label>
          </>
        )}
      </div>
      <p role="status">{message}</p>
      {!editor && (
        <p className="text-sm text-muted-foreground">
          {query.data.count} pending · Oldest first · Updated{" "}
          {new Date(query.data.asOf).toUTCString()}
        </p>
      )}
      {editor && approved && (
        <p className="notice-band">
          Latest internal approval · v{approved.revision} ·{" "}
          {formatBillingAmount(approved.plan.budget, editor.currency)} estimate ·{" "}
          {editor.billed >= approved.plan.budget
            ? "At or above estimate"
            : "Remaining after saved invoices " +
              formatBillingAmount(approved.plan.budget - editor.billed, editor.currency)}
        </p>
      )}
      {editor &&
        !pending &&
        (editor.plan ? (
          <Decision
            key={"submit" + (latest?.revision ?? 0)}
            scope={revisionScope.parse(scope)}
            expected={latest?.revision ?? 0}
            plan={editor.plan}
            refresh={refresh}
          />
        ) : (
          <p>Enter a positive estimate and valid costs above to submit a version.</p>
        ))}
      {!rows.length && <p>No matching revisions.</p>}
      {rows.map((r) => {
        const money = (v: number) => formatBillingAmount(v, r.scope.currency);
        const restored = restorePlan(r.plan);
        const prior = editor ? all.find((v) => v.revision === r.revision - 1) : undefined;
        const delta = (value: number) =>
          value === 0 ? "unchanged" : (value > 0 ? "up " : "down ") + money(Math.abs(value));
        const changed = !!editor && editor.billed !== r.plan.billed;
        return (
          <details key={r.id} className="border-t py-2">
            <summary className="cursor-pointer break-words">
              {r.matter} · v{r.revision} · {r.status} · {money(r.plan.budget)} · {r.submitted}
              {!editor && (
                <span className="block text-sm">
                  Waiting{" "}
                  {Math.max(
                    0,
                    Math.floor((query.data.asOf - Date.parse(r.submittedAt)) / 86400000),
                  )}
                  d · {r.scope.currency} ·{" "}
                  {r.total > r.plan.budget ? (
                    <strong className="text-destructive">
                      {money(r.total - r.plan.budget)} over estimate
                    </strong>
                  ) : (
                    money(r.plan.budget - r.total) + " remaining"
                  )}
                </span>
              )}
            </summary>
            <div className="space-y-2 py-3 text-sm">
              <p>
                Submitted {new Date(r.submittedAt).toUTCString()} · {r.note}
              </p>
              <p>
                Saved invoices {money(r.plan.billed)} · Other costs {money(r.plan.extra)}
              </p>
              {restored.phases.map((p, i) => (
                <p key={i}>
                  {p.name} · {p.hours} h × {money(r.plan.phases[i]!.rate)} · {money(phaseFee(p))}
                </p>
              ))}
              <strong>
                Projected {money(r.total)} · {money(Math.abs(r.plan.budget - r.total))}{" "}
                {r.total > r.plan.budget ? "over estimate" : "remaining"}
              </strong>
              {prior && (
                <p>
                  Compared with v{prior.revision} · Estimate{" "}
                  {delta(r.plan.budget - prior.plan.budget)} · Projection{" "}
                  {delta(r.total - prior.total)} · Saved invoices{" "}
                  {delta(r.plan.billed - prior.plan.billed)}
                </p>
              )}
              {r.reviewedAt && (
                <p>
                  {r.status} · {r.reviewed} · {new Date(r.reviewedAt).toUTCString()} ·{" "}
                  {r.reviewNote}
                </p>
              )}
              {changed && (
                <p className="notice-band">
                  Saved invoice totals have changed. Recalculate against current invoices before
                  proceeding.
                </p>
              )}
              {editor && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Replace the working inputs with this version and recalculate using the loaded invoices?",
                      )
                    )
                      editor.restore(restored);
                  }}
                >
                  Load v{r.revision} into planner
                </Button>
              )}
              {r.status === "pending" && (
                <Decision
                  scope={r.scope}
                  expected={r.revision}
                  author={r.mine}
                  changed={changed}
                  refresh={refresh}
                />
              )}
            </div>
          </details>
        );
      })}
      <ProfilePages
        label="Estimates"
        offset={offset}
        size={10}
        shown={rows.length}
        total={query.data.count}
        change={page}
      />
    </div>
  );
}
function Decision({
  scope,
  expected,
  plan,
  author,
  changed,
  refresh,
}: {
  scope: Row["scope"];
  expected: number;
  plan?: CostPlan;
  author?: boolean;
  changed?: boolean;
  refresh: (text: string) => void;
}) {
  const save = useServerFn(recordRevision);
  const [note, write] = useState(""),
    [busy, lock] = useState(false);
  const pending = useRef(false);
  async function act(action: "submit" | "approved" | "returned" | "withdrawn") {
    if (pending.current || !note.trim()) return;
    pending.current = true;
    lock(true);
    try {
      await save({ data: { ...scope, expected, action, plan: plan ?? null, note } });
      refresh(
        action === "submit"
          ? "Version submitted for independent review."
          : "Version " + expected + " " + action + ".",
      );
    } catch {
      refresh(
        "Could not confirm the change. Check the refreshed history and invoice totals before retrying.",
      );
    } finally {
      pending.current = false;
      lock(false);
    }
  }
  return (
    <fieldset className="space-y-2" disabled={busy}>
      <label className="block">
        {plan ? "Scope and reason for this estimate" : "Decision note"}
        <textarea
          className="field w-full"
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        {plan ? (
          <Button disabled={!note.trim()} onClick={() => act("submit")}>
            Submit version {expected + 1}
          </Button>
        ) : author ? (
          <Button variant="outline" disabled={!note.trim()} onClick={() => act("withdrawn")}>
            Withdraw my submission
          </Button>
        ) : (
          <>
            <Button disabled={!note.trim() || changed} onClick={() => act("approved")}>
              Approve internally
            </Button>
            <Button variant="outline" disabled={!note.trim()} onClick={() => act("returned")}>
              Return for changes
            </Button>
          </>
        )}
      </div>
    </fieldset>
  );
}
