import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { loadGraph, reviewClaim } from "@/lib/legalos/ai/search.functions";
import type { Decision, GraphPage } from "@/lib/legalos/ai/graph";
import { Button } from "@/components/ui/button";

type Edge = GraphPage["edges"][number];
const when = (date: string) => new Date(date).toLocaleString("en-AU");
export function EvidenceGraph({
  firmId,
  matterId,
  open,
}: {
  firmId: string;
  matterId: string;
  open: (version: string) => void;
}) {
  const read = useServerFn(loadGraph);
  const decide = useServerFn(reviewClaim);
  const [page, setPage] = useState<GraphPage>();
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState({ history: false, filter: "", offset: 0 });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function run(next = query, decision?: Decision) {
    if (pending.current) return;
    const ctl = new AbortController();
    pending.current = ctl;
    setBusy(true);
    setFailed(false);
    setPage(undefined);
    setQuery(next);
    setFilter(next.filter);
    try {
      if (decision) await decide({ data: decision, signal: ctl.signal });
      if (ctl.signal.aborted) return;
      const data = await read({ data: { firmId, matterId, ...next }, signal: ctl.signal });
      if (!ctl.signal.aborted) setPage(data);
    } catch {
      if (!ctl.signal.aborted) setFailed(true);
    } finally {
      pending.current = null;
      if (!ctl.signal.aborted) setBusy(false);
    }
  }
  const explore = (value: string) => run({ ...query, filter: value.slice(0, 240), offset: 0 });
  return (
    <section className="space-y-3 rounded-lg border p-4 break-words">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Evidence graph</h3>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => run()}>
          {busy ? "Updating…" : page ? "Refresh graph" : "Open evidence graph"}
        </Button>
      </div>
      {failed && (
        <p role="alert">
          Unable to confirm the latest review. Reload the graph and check access before retrying.
        </p>
      )}
      {page && (
        <>
          <p className="text-sm">
            Select a name or value to find related mentions. Matching text does not establish
            identity. Check each original before relying on a link.
          </p>
          {!page.canReview && (
            <p className="text-sm">Read only · Solicitor access required to review facts.</p>
          )}
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void explore(filter.trim());
            }}
          >
            <input
              aria-label="Search graph"
              className="field min-w-0 flex-1"
              maxLength={240}
              value={filter}
              placeholder="Name, fact or file"
              onChange={(e) => setFilter(e.target.value)}
            />
            <Button type="submit" size="sm">
              Find links
            </Button>
            {(filter || query.filter) && (
              <Button variant="outline" size="sm" type="button" onClick={() => explore("")}>
                Clear
              </Button>
            )}
          </form>
          <label className="flex gap-2 text-sm">
            <input
              type="checkbox"
              checked={query.history}
              onChange={(e) => run({ ...query, history: e.target.checked, offset: 0 })}
            />
            Include superseded evidence
          </label>
          {!page.edges.length && (
            <p>
              {query.filter
                ? "No matches. Clear the search to see other links."
                : "No links on this page. The index recognises labelled facts such as “Witness: Alex Smith” and explicit relationships such as “Alice Smith represents Casey Jones.”"}
            </p>
          )}
          {page.edges.slice(0, 25).map((edge) => (
            <Claim
              key={edge.id}
              edge={edge}
              open={open}
              explore={explore}
              canReview={page.canReview}
              save={(verdict, correction) =>
                run(query, {
                  firmId,
                  matterId,
                  edge: edge.id,
                  expected: edge.decisions[0]?.revision ?? 0,
                  verdict,
                  correction,
                })
              }
            />
          ))}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {query.offset > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => run({ ...query, offset: query.offset - 25 })}
              >
                Previous links
              </Button>
            )}
            Page {query.offset / 25 + 1}
            {page.edges.length > 25 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => run({ ...query, offset: query.offset + 25 })}
              >
                Next links
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
function Claim({
  edge,
  open,
  explore,
  canReview,
  save,
}: {
  edge: Edge;
  open: (id: string) => void;
  explore: (s: string) => void;
  canReview: boolean;
  save: (v: Decision["verdict"], c: string | null) => void;
}) {
  const { claim, decisions } = edge;
  const latest = decisions[0];
  const [choice, setChoice] = useState<Decision["verdict"]>();
  const [value, setValue] = useState("");
  return (
    <article className="space-y-2 rounded-md border p-3 text-sm">
      <p className="font-semibold">
        {edge.live
          ? (latest?.verdict ?? "Awaiting review")
          : "Superseded · do not rely on this link"}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {claim.subject ? (
          <button className="text-link break-all" onClick={() => explore(claim.subject!)}>
            {claim.subject}
          </button>
        ) : (
          <span>{edge.name}</span>
        )}
        <span>→ {claim.predicate} →</span>
        <button
          className="text-link break-all"
          onClick={() => explore(latest?.correction ?? claim.object)}
        >
          {latest?.correction ?? claim.object}
        </button>
      </div>
      <blockquote className="border-l-2 pl-3">“{claim.quote}”</blockquote>
      <button className="text-link text-left" onClick={() => open(edge.version_id)}>
        {edge.name} · v{edge.version_number} ·{" "}
        {edge.page ? "Page " + edge.page : "Excerpt " + edge.ordinal}
      </button>
      <details>
        <summary>Change history ({latest?.revision ?? 0} reviews)</summary>
        <p>Indexed {when(edge.captured)}</p>
        {edge.retired && <p>Superseded {when(edge.retired)}</p>}
        {decisions.map((d) => (
          <p className="break-all" key={d.revision}>
            #{d.revision} · {d.verdict} {d.correction} · {when(d.decided)} · Reviewer {d.reviewer}
          </p>
        ))}
        {(latest?.revision ?? 0) > 50 && <p>Showing the latest 50 reviews.</p>}
      </details>
      {canReview && edge.live && (
        <>
          <div className="flex flex-wrap gap-2">
            {(["approved", "rejected", "corrected"] as const).map((v, i) => (
              <Button
                key={v}
                size="sm"
                variant="outline"
                aria-pressed={choice === v}
                onClick={() => setChoice(v)}
              >
                {["Approve original", "Reject", "Correct value"][i]}
              </Button>
            ))}
          </div>
          {choice && (
            <div className="space-y-2">
              {choice === "corrected" ? (
                <input
                  aria-label="Corrected value"
                  className="field w-full"
                  maxLength={240}
                  placeholder="Replacement value only"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              ) : (
                <p>
                  {choice === "approved"
                    ? "Approve the original extraction?"
                    : "Reject this extraction?"}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={
                    choice === "corrected" && (!value.trim() || value.trim() === claim.object)
                  }
                  onClick={() => save(choice, choice === "corrected" ? value.trim() : null)}
                >
                  Confirm review
                </Button>
                <Button variant="outline" size="sm" onClick={() => setChoice(undefined)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </article>
  );
}
