import { EvidenceTask, type Assignment } from "./evidence-task";
import { ContractMap } from "./contract-map";
import { ClauseReview } from "./clause-review";
import { EvidenceTimeline } from "./evidence-timeline";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { loadIntelligence } from "@/lib/legalos/ai/search.functions";
import { Button } from "@/components/ui/button";

export function MatterIntelligence({
  prepare,
  firmId,
  matterId,
  open,
}: {
  prepare?: ((q: string) => void) | undefined;
  firmId: string;
  matterId: string;
  open: (id: string) => void;
}) {
  const [task, selectTask] = useState<{ id: string; title: string }>();
  const assign: Assignment = (id, title) => selectTask({ id, title });
  const read = useServerFn(loadIntelligence);
  const [result, setResult] = useState<Awaited<ReturnType<typeof read>>>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function scan() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setFailed(false);
    setResult(undefined);
    setFilter("");
    try {
      const data = await read({ data: { firmId, matterId }, signal: controller.signal });
      if (!controller.signal.aborted) setResult(data);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <section className="rounded-lg border p-4 space-y-3 break-words">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Matter intelligence</h3>
        <Button size="sm" variant="outline" disabled={busy} onClick={scan}>
          {busy ? "Reviewing files…" : result ? "Refresh intelligence" : "Review indexed files"}
        </Button>
      </div>
      <p className="text-sm">
        Find people, allegations, exhibits and conflicting records across indexed files. This review
        uses extraction rules without a model call.
      </p>
      {failed && <p role="alert">Review unavailable. Check matter access and hosted indexing.</p>}
      {result && (
        <>
          <p role="status">
            {result.files.length} files reviewed · {result.excerptCount} excerpts ·{" "}
            {result.coverage.pending} processing · {result.coverage.failed} failed or unsupported
          </p>
          <p className="text-sm">
            Unverified snapshot. Indexed facts and explicit relationships update with evidence.
            Refresh to see changes. Names alone do not establish identity. OCR is listed separately.{" "}
            {result.more && (
              <strong>Partial coverage. Limit of 12 files or 1,024 excerpts reached.</strong>
            )}
          </p>
          {task && result.sources[task.id] && (
            <EvidenceTask
              initial={task.title}
              firmId={firmId}
              matterId={matterId}
              source={result.sources[task.id]!}
              close={() => selectTask(undefined)}
            />
          )}
          {result.contractFindings?.length > 0 && (
            <ContractMap
              assign={assign}
              items={result.contractFindings}
              total={result.contractFindingCount}
              sources={result.sources}
              open={open}
            />
          )}
          {result.accounts?.length > 0 && (
            <EvidenceTimeline
              assign={assign}
              prepare={prepare}
              open={open}
              accounts={result.accounts}
              accountCount={result.accountCount}
              sources={Object.fromEntries(
                Object.entries(result.sources).map(([id, s]) => [
                  id,
                  {
                    ...s,
                    file: result.files.find((f) => f.version === s.version)?.name ?? s.label,
                  },
                ]),
              )}
            />
          )}
          {result.clauses?.length > 0 && (
            <ClauseReview
              assign={assign}
              clauses={result.clauses}
              clauseCount={result.clauseCount}
              sources={result.sources}
              open={open}
              prepare={prepare}
            />
          )}
          <details>
            <summary>Files reviewed</summary>
            {result.files.map((f) => (
              <p key={f.version}>
                <button className="text-link text-left" onClick={() => open(f.version)}>
                  {f.name}
                </button>{" "}
                · {f.count} excerpts · {f.scans} OCR
              </p>
            ))}
          </details>
          {!result.sections.length ? (
            result.clauseCount || result.contractFindingCount ? null : (
              <p>No matching patterns found. Check original files before drawing conclusions.</p>
            )
          ) : (
            <>
              <input
                className="field w-full"
                aria-label="Filter findings"
                placeholder="Filter findings by name, issue or file"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              {result.sections.map((group) => {
                const matches = group.items.filter((row) =>
                  [row.label, row.quote, result.sources[row.sourceId]?.label]
                    .join(" ")
                    .toLowerCase()
                    .includes(filter.trim().toLowerCase()),
                );
                return (
                  <details key={group.section} className="border-t pt-2">
                    <summary className="cursor-pointer font-medium">
                      {group.section} · {matches.length}
                      {group.count > group.items.length
                        ? " of " + group.count + " (first 100 shown)"
                        : ""}
                    </summary>
                    {matches.map((r, i) => {
                      const s = result.sources[r.sourceId]!;
                      return (
                        <article key={i} className="space-y-1 py-3 text-sm">
                          <strong>{r.label}</strong>
                          <p>“{r.quote}”</p>
                          <button className="text-link text-left" onClick={() => open(s.version)}>
                            {r.sourceId} · {s.label}
                          </button>
                          {!s.ocr && (
                            <button
                              className="text-link block"
                              onClick={() => assign(r.sourceId, "Check original evidence")}
                            >
                              Assign review
                            </button>
                          )}
                        </article>
                      );
                    })}
                  </details>
                );
              })}
            </>
          )}
        </>
      )}
    </section>
  );
}
