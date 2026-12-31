import { EvidenceTimeline } from "./evidence-timeline";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useRef, useEffect, useState } from "react";
import type { BundleRequest, BundleResponse } from "@/lib/legalos/ai/bundle-search";
import { Button } from "@/components/ui/button";
export function BundleReader() {
  const worker = useRef<Worker | null>(null);
  const [analysis, analyse] = useState<Extract<BundleResponse, { type: "analysis" }>>();
  const [state, set] = useState<Exclude<BundleResponse, { type: "result" | "page" }>>();
  const [results, show] = useState<Extract<BundleResponse, { type: "result" }>>();
  const [page, view] = useState<Extract<BundleResponse, { type: "page" }>>();
  const [name, label] = useState("");
  const [busy, wait] = useState(false);
  const [query, ask] = useState("");
  const [related, expandTerms] = useState(false);
  const [phrase, exact] = useState(false);
  useEffect(() => () => worker.current?.terminate(), []);
  function clear() {
    worker.current?.terminate();
    worker.current = null;
    analyse(undefined);
    set(undefined);
    ask("");
    show(undefined);
    view(undefined);
    label("");
    wait(false);
    exact(false);
    expandTerms(false);
  }
  function send(message: BundleRequest) {
    worker.current?.postMessage(message);
  }
  function open(file: File) {
    clear();
    label(file.name);
    const fail = () => {
      clear();
      set({ type: "error", message: "The reader stopped. Try a smaller PDF." });
    };
    try {
      const w = new Worker(new URL("./bundle.worker.ts", import.meta.url), { type: "module" });
      worker.current = w;
      w.onerror = () => {
        if (worker.current === w) fail();
      };
      w.onmessage = (e: MessageEvent<BundleResponse>) => {
        if (w !== worker.current) return;
        const v = e.data;
        if (v.type === "analysis") {
          analyse(v);
          wait(false);
        } else if (v.type === "result") {
          wait(false);
          show(v);
          view(undefined);
        } else if (v.type === "page") view(v);
        else if (v.type === "ready" || v.type === "progress" || v.type === "error") set(v);
      };
      set({ type: "progress", done: 0, total: 0 });
      send({ file });
    } catch {
      fail();
    }
  }
  function search(offset: number) {
    wait(true);
    send({ query, phrase, related, offset });
  }
  return (
    <details className="ev-desk">
      <summary>
        Large PDF review <span>Local search · up to 8,000 pages</span>
      </summary>
      <div className="ev-inner">
        <p>
          This device searches extracted text. No upload, AI answer or matter record is created.
          Check original pages before relying on excerpts. Scans need separate OCR. Clear the file
          when finished.
        </p>
        {!name ? (
          <label>
            Choose a text PDF · 128 MiB maximum
            <input
              className="field w-full"
              type="file"
              accept=".pdf"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) open(f);
              }}
            />
          </label>
        ) : (
          <div className="ev-bar">
            <b>{name}</b>
            <button onClick={clear}>
              {state?.type === "progress" ? "Cancel reading" : "Clear file"}
            </button>
          </div>
        )}
        {state?.type === "error" && <p role="alert">{state.message}</p>}
        {state?.type === "progress" && (
          <p role="status">
            Reading {state.done} of {state.total || "unknown"} pages…
          </p>
        )}
        {state?.type === "ready" && (
          <>
            <p role="status">
              {state.total - state.gaps.length} of {state.total} pages have extracted text. Mixed
              image and text pages may be incomplete.
            </p>
            {!!state.gaps.length && (
              <details>
                <summary>Check {state.gaps.length} blank or unreadable pages</summary>
                <p>{state.gaps.join(", ")}</p>
              </details>
            )}
            {!analysis ? (
              <Button
                variant="outline"
                disabled={busy || state.gaps.length === state.total}
                onClick={() => {
                  wait(true);
                  send({ analyse: true });
                }}
              >
                Check timeline and contradictions
              </Button>
            ) : (
              <>
                {analysis.skipped.length > 0 && (
                  <p role="alert">
                    Partial analysis · {analysis.skipped.length} pages outside limits. See report
                    for page numbers. Text search still covers all readable pages.
                  </p>
                )}
                {analysis.accounts.length > 0 ? (
                  <EvidenceTimeline
                    local
                    accounts={analysis.accounts}
                    accountCount={analysis.accountCount}
                    sources={Object.fromEntries(
                      analysis.accounts.flatMap((a) =>
                        a.citations.map((c) => [
                          c.sourceId,
                          {
                            label: "Read page " + c.sourceId.slice(1),
                            file: "Local PDF",
                            version: c.sourceId,
                          },
                        ]),
                      ),
                    )}
                    open={(id) => send({ page: Number(id.slice(1)) })}
                  />
                ) : (
                  <p>
                    No supported timeline patterns detected. Check the report for identity issues.
                  </p>
                )}
                <details>
                  <summary>Review report · page references</summary>
                  <pre className="max-h-72 overflow-auto whitespace-pre-wrap">
                    {analysis.report}
                  </pre>
                </details>
                <Button
                  variant="outline"
                  onClick={() => {
                    const url = URL.createObjectURL(
                      new Blob([analysis.report], { type: "text/plain;charset=utf-8" }),
                    );
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "local-review.txt";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 30000);
                  }}
                >
                  Download local report
                </Button>
              </>
            )}
            {page && (
              <Dialog
                open
                onOpenChange={(v) => {
                  if (!v) view(undefined);
                }}
              >
                <DialogContent>
                  <DialogTitle>Page {page.page}</DialogTitle>
                  <DialogDescription>Extracted text · verify the original PDF</DialogDescription>
                  <p className="max-h-[65vh] overflow-auto break-words">{page.text}</p>
                </DialogContent>
              </Dialog>
            )}
            <form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                search(0);
              }}
            >
              <label>
                Search the PDF
                <input
                  className="field w-full"
                  type="search"
                  disabled={busy}
                  maxLength={240}
                  value={query}
                  onChange={(e) => {
                    ask(e.target.value);
                    show(undefined);
                    view(undefined);
                  }}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={phrase}
                  onChange={(e) => {
                    exact(e.target.checked);
                    if (e.target.checked) expandTerms(false);
                    show(undefined);
                    view(undefined);
                  }}
                />{" "}
                Exact phrase
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={related}
                  onChange={(e) => {
                    expandTerms(e.target.checked);
                    if (e.target.checked) exact(false);
                    show(undefined);
                    view(undefined);
                  }}
                />{" "}
                Include related wording
              </label>
              {related && (
                <p className="text-xs text-muted-foreground">
                  Matches common alternatives and abbreviations together in a passage. Check who did
                  what and whether the account is disputed.
                </p>
              )}
              <Button disabled={busy || !query.trim() || state.total === state.gaps.length}>
                {busy ? "Processing…" : "Search all readable pages"}
              </Button>
            </form>
            {results && (
              <>
                <div className="ev-bar">
                  <span role="status">
                    {results.count} matching pages ·{" "}
                    {phrase
                      ? "phrase order"
                      : related
                        ? "ranked by nearby clues"
                        : "ranked by distinct keywords"}
                  </span>
                  {results.offset > 0 && (
                    <button disabled={busy} onClick={() => search(results.offset - 20)}>
                      Previous results
                    </button>
                  )}
                  {results.offset + 20 < results.count && (
                    <button disabled={busy} onClick={() => search(results.offset + 20)}>
                      Next results
                    </button>
                  )}
                </div>
                {results.hits.map((h) => (
                  <article key={h.page} className="border-t pt-2">
                    <button onClick={() => send({ page: h.page })}>
                      Page {h.page} · Read text
                    </button>
                    {h.terms && <p className="text-xs">Matched wording · {h.terms.join(" · ")}</p>}
                    {h.cue && <strong className="text-sm">{h.cue}</strong>}
                    <p>{h.quote}</p>
                  </article>
                ))}
              </>
            )}
          </>
        )}
      </div>
    </details>
  );
}
