import type { Assignment } from "./evidence-task";
import { useState } from "react";
import { TextChanges } from "./text-changes";
import type { ClauseHit } from "@/lib/legalos/ai/clause-review";
import "./evidence-timeline.css";
export function ClauseReview({
  clauses,
  clauseCount,
  sources,
  open,
  assign,
  prepare,
}: {
  clauses: ClauseHit[];
  clauseCount: number;
  sources: Record<string, { version: string; label: string }>;
  open: (id: string) => void;
  assign?: Assignment;
  prepare?: ((q: string) => void) | undefined;
}) {
  const [topic, select] = useState("");
  const [pair, setPair] = useState<ClauseHit[]>([]);
  const options = [...new Set(clauses.flatMap((c) => c.topics.map((t) => t.title)))].sort();
  const filtered = clauses.filter((c) => !topic || c.topics.some((t) => t.title === topic));
  const [a, b] = pair;
  return (
    <details className="ev-desk">
      <summary>
        Contract review{" "}
        <span>
          {clauses.length} of {clauseCount} excerpts
        </span>
      </summary>
      <div className="ev-inner">
        <p>
          Keyword matches can include commentary or partial clauses. Verify definitions, amendments
          and the operative version. These prompts do not establish risk or enforceability.
        </p>
        <div className="ev-controls">
          <label>
            Clause topic
            <select value={topic} onChange={(e) => select(e.target.value)}>
              <option value="">All topics</option>
              {options.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        </div>
        {a && (
          <section className="ev-pair">
            <div className="ev-bar">
              <b>Compare wording</b>
              <button onClick={() => setPair([])}>Clear selection</button>
            </div>
            <p>First · {sources[a.sourceId]?.label}</p>
            {b ? (
              <>
                <p>Second · {sources[b.sourceId]?.label}</p>
                <TextChanges before={a.quote} after={b.quote} />
                <button onClick={() => setPair([b, a])}>Reverse comparison</button>
              </>
            ) : (
              <p>Choose a second excerpt to highlight changes.</p>
            )}
          </section>
        )}
        {filtered.map((c) => {
          const source = sources[c.sourceId]!;
          const active = pair.includes(c);
          const checks = c.topics.filter((t) => !topic || t.title === topic);
          return (
            <article className="border-t pt-3 space-y-2" key={c.sourceId + c.quote}>
              <button onClick={() => open(source.version)}>{source.label}</button>
              <blockquote className="border-l-2 pl-3 whitespace-pre-wrap">{c.quote}</blockquote>
              {checks.map((t) => (
                <p key={t.title}>
                  <b>{t.title}</b> · {t.check}
                </p>
              ))}
              <div className="ev-bar">
                <button
                  aria-pressed={active}
                  disabled={!active && pair.length >= 2}
                  onClick={() => setPair(active ? pair.filter((p) => p !== c) : [...pair, c])}
                >
                  {active ? "Deselect" : "Select to compare"}
                </button>
                {assign && (
                  <button
                    onClick={() =>
                      assign(c.sourceId, "Check " + checks[0]!.title.toLowerCase() + " clause")
                    }
                  >
                    Assign review
                  </button>
                )}
                {prepare && (
                  <button
                    onClick={() =>
                      prepare(
                        "Compare the " +
                          checks[0]!.title.toLowerCase() +
                          " provisions across the matter documents. " +
                          checks[0]!.check +
                          " Cite each source and flag unresolved differences.",
                      )
                    }
                  >
                    Prepare AI question
                  </button>
                )}
              </div>
            </article>
          );
        })}
        {prepare && (
          <p>
            Preparing a question fills the search box. Search retrieves current matter excerpts
            again. Review them before requesting generation.
          </p>
        )}
      </div>
    </details>
  );
}
