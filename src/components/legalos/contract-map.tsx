import { useState } from "react";
import type { ContractFinding } from "@/lib/legalos/ai/contract-map";
import type { Assignment } from "./evidence-task";
import { TextChanges } from "./text-changes";
export function ContractMap({
  items,
  total,
  open,
  assign,
  sources,
}: {
  items: ContractFinding[];
  total: number;
  open: (v: string) => void;
  assign: Assignment;
  sources: Record<string, { label: string }>;
}) {
  const [term, filter] = useState("");
  const [issues, only] = useState(false);
  const visible = items.filter(
    (item) =>
      (!issues || item.checks.length) &&
      [item.label, item.title, ...item.records.map((r) => r.quote)]
        .join(" ")
        .toLowerCase()
        .includes(term.toLowerCase().trim()),
  );
  return (
    <details className="ev-desk">
      <summary>
        Agreement changes and definitions{" "}
        <span>
          {items.length} of {total}
        </span>
      </summary>
      <div className="ev-inner">
        <p>
          Explicit agreement IDs connect documents. Unlabelled versions stay separate. Verify all
          references and check for missing pages and superseding instruments.
        </p>
        <input
          className="field"
          type="search"
          placeholder="Search a term, agreement or clause"
          aria-label="Search contract findings"
          value={term}
          onChange={(e) => filter(e.target.value)}
        />
        <label>
          <input type="checkbox" checked={issues} onChange={(e) => only(e.target.checked)} /> Only
          findings with checks
        </label>
        {!visible.length && <p>No matching findings.</p>}
        {visible.map((item, i) => (
          <details className="border-t pt-3" key={item.label + item.title + i}>
            <summary>
              {item.label} · {item.title} · {item.records.length} of {item.count} matches
            </summary>
            {item.checks.map((c) => (
              <p className="my-2" key={c}>
                {c}
              </p>
            ))}
            {item.records.map((r, j) => (
              <article className="ev-quotes" key={j}>
                <div>
                  <blockquote>{r.quote}</blockquote>
                  <button onClick={() => open(r.version)}>{sources[r.sourceId]?.label}</button>
                  <button
                    onClick={() =>
                      assign(r.sourceId, "Verify contract wording and effective version")
                    }
                  >
                    Assign review
                  </button>
                  {j > 0 && (
                    <details>
                      <summary>Compare with preceding excerpt</summary>
                      <TextChanges before={item.records[j - 1]!.quote} after={r.quote} />
                    </details>
                  )}
                </div>
              </article>
            ))}
          </details>
        ))}
      </div>
    </details>
  );
}
