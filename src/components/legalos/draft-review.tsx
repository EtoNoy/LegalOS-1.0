import { useState, useMemo, useEffect } from "react";
import { diffWordsWithSpace } from "diff";
import { useServerFn } from "@tanstack/react-start";
import { useEditorState, type Editor } from "@tiptap/react";
import { loadGraph } from "@/lib/legalos/ai/search.functions";
import {
  checkSources,
  scanDraft,
  keyOf,
  changedFigures,
  type SourceRef,
} from "@/lib/legalos/draft-review";

export function TextChanges({ before, after }: { before: string; after: string }) {
  const changes = useMemo(
    () =>
      before.length + after.length > 80000
        ? undefined
        : diffWordsWithSpace(before, after, { maxEditLength: 1200, timeout: 80 }),
    [before, after],
  );
  const figures = useMemo(() => changedFigures(before, after), [before, after]);
  return (
    <section className="change-review">
      {(figures.removed.length > 0 || figures.added.length > 0) && (
        <div className="figure-check">
          <strong>Review numbers and dates</strong>
          {figures.removed.length > 0 && <p>Removed · {figures.removed.join(", ")}</p>}
          {figures.added.length > 0 && <p>New · {figures.added.join(", ")}</p>}
        </div>
      )}
      {before === after ? (
        <p>No text changes. Check formatting and page settings separately.</p>
      ) : changes ? (
        <>
          <p>
            <del>Removed</del> <ins>Added</ins> · Text only
          </p>
          <div className="change-body">
            {changes.map((c, i) =>
              c.added ? (
                <ins key={i}>{c.value}</ins>
              ) : c.removed ? (
                <del key={i}>{c.value}</del>
              ) : (
                c.value
              ),
            )}
          </div>
        </>
      ) : (
        <>
          <p>Too many changes for inline comparison.</p>
          <details>
            <summary>Earlier text</summary>
            <div className="change-body">{before}</div>
          </details>
          <div className="change-body">{after}</div>
        </>
      )}
    </section>
  );
}
export function DraftCheck({
  onSelectFact,
  editor,
  scope,
}: {
  onSelectFact?: ((fact: import("@/lib/legalos/draft-evidence").Picked) => void) | undefined;
  editor: Editor;
  scope: { firmId: string; matterId: string };
}) {
  const doc = useEditorState({ editor, selector: ({ editor: e }) => e.state.doc });
  const issues = useMemo(() => scanDraft(doc), [doc]);
  const refs: SourceRef[] = doc.attrs["sources"] ?? [];
  const read = useServerFn(loadGraph);
  const [run, recheck] = useState(0);
  const [status, setStatus] = useState("Checking…");
  const [results, setResults] = useState<Awaited<ReturnType<typeof checkSources>>>([]);
  const { firmId, matterId } = scope;
  const saved = doc.attrs["sources"] as SourceRef[] | null;
  useEffect(() => {
    setResults([]);
    if (!saved?.length) return;
    const ctl = new AbortController();
    setStatus("Checking…");
    void checkSources(saved, (offset) =>
      read({ data: { firmId, matterId, offset, history: false, filter: "" }, signal: ctl.signal }),
    )
      .then((items) => {
        if (!ctl.signal.aborted) {
          setResults(items);
          setStatus("");
        }
      })
      .catch(() => {
        if (!ctl.signal.aborted) setStatus("Could not check sources. Check access and retry.");
      });
    return () => ctl.abort();
  }, [saved, read, run, firmId, matterId]);
  return (
    <div className="draft-outline draft-check">
      <h4>Draft checks</h4>
      <p>
        {issues.length
          ? issues.length + " possible issues"
          : "No obvious placeholders or repeated words found."}
      </p>
      {issues.length > 100 && <p>Showing the first 100. Resolve these to see more.</p>}
      {issues.length > 0 && (
        <div className="check-list">
          {issues.slice(0, 100).map((issue) => (
            <button
              key={issue.from}
              onClick={() =>
                editor
                  .chain()
                  .focus()
                  .setTextSelection({ from: issue.from, to: issue.to })
                  .scrollIntoView()
                  .run()
              }
            >
              <small>{issue.label}</small>
              {issue.text}
            </button>
          ))}
        </div>
      )}
      <h4>Linked evidence ({refs.length})</h4>
      <p>
        These facts were linked to the draft. Check each claim against the original. A current
        review does not verify the wording.
      </p>
      {!refs.length ? (
        <p>No linked sources. Use Sources to select reviewed facts.</p>
      ) : (
        <>
          <button onClick={() => recheck((n) => n + 1)}>Recheck evidence</button>
          {status && <p role="status">{status}</p>}
          {results.map(({ ref, current, quote }, i) => (
            <article key={keyOf(ref)}>
              <strong>
                {current ? "Current review" : "Needs review"} · {i + 1}
              </strong>
              {current ? (
                <>
                  <p>{current.fact}</p>
                  <small>
                    {current.label} · review {ref.revision}
                  </small>
                  {onSelectFact && (
                    <button onClick={() => onSelectFact(current)}>Select for assistant</button>
                  )}
                  <details>
                    <summary>Original excerpt</summary>
                    {quote}
                  </details>
                </>
              ) : (
                <p>
                  Review {ref.revision} could not be confirmed. The source may have changed, moved
                  or become unavailable. Check Sources.
                </p>
              )}
              <button
                onClick={() =>
                  editor.view.dispatch(
                    editor.state.tr.setDocAttribute(
                      "sources",
                      refs.filter((r) => keyOf(r) !== keyOf(ref)),
                    ),
                  )
                }
              >
                Unlink from draft
              </button>
            </article>
          ))}
        </>
      )}
    </div>
  );
}
