import { useMemo } from "react";
import { diffWordsWithSpace } from "diff";
import { changedFigures } from "@/lib/legalos/draft-review";
import "./text-changes.css";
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
