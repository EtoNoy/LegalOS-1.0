import { useMemo } from "react";
import { firmReview, type FirmHit } from "@/lib/legalos/ai/firm-review";
import { ListChecks } from "lucide-react";

export function EvidenceReview({
  firmId,
  question,
  hits,
  scope,
  select,
  review,
}: {
  firmId: string;
  question: string;
  hits: FirmHit[];
  scope?: string | undefined;
  select: (id: string) => void;
  review: (title: string) => void;
}) {
  const groups = useMemo(() => firmReview(firmId, question, hits), [firmId, question, hits]);
  if (!groups.length) return null;
  function citation(index: number) {
    const hit = hits[index]!;
    return (
      <button
        type="button"
        className="text-left text-xs font-medium underline underline-offset-4"
        onClick={(event) => {
          const article = event.currentTarget.closest("article");
          const jump = () => {
            const source = article?.querySelector<HTMLElement>('[data-excerpt="' + index + '"]');
            source?.focus({ preventScroll: true });
            source?.scrollIntoView?.({ block: "center" });
          };
          if (scope && scope !== hit.matter_id) select(hit.matter_id);
          requestAnimationFrame(jump);
        }}
      >
        S{index + 1} · {hit.name} ·{" "}
        {hit.page_number ? "p. " + hit.page_number : "excerpt " + hit.ordinal}
      </button>
    );
  }
  return (
    <section className="rounded-2xl border bg-muted/30 p-4 space-y-3" aria-label="Evidence review">
      <h3 className="font-semibold">
        Evidence review · {groups.length} {groups.length === 1 ? "matter" : "matters"}
      </h3>
      <p className="text-xs leading-5 text-muted-foreground">
        Based on the returned excerpts only. Check each original before relying on a match. We
        compare accounts within each matter and exclude OCR from chronology and conflict checks.
      </p>
      {!scope && groups.length > 1 && groups[0]!.best.count > 0 && (
        <p className="text-xs">
          Ordered by reference or quoted wording, then by clues together in one excerpt.{" "}
          {groups[0]!.best.exact === groups[1]!.best.exact &&
            groups[0]!.best.count === groups[1]!.best.count &&
            "Several matters tie for the closest match."}
        </p>
      )}
      {groups.length > 1 && (
        <label className="block text-xs">
          Show excerpts for
          <select
            className="select-field mt-1 w-full"
            value={scope ?? ""}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">All matching matters</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title} · S{g.firstIndex + 1}
              </option>
            ))}
          </select>
        </label>
      )}
      {groups
        .filter((g) => !scope || g.id === scope)
        .map((g) => (
          <div className="rounded-xl border bg-card p-3 space-y-2" key={g.id}>
            <h4 className="font-semibold">
              {g.title} · {g.documents} {g.documents === 1 ? "document" : "documents"}
            </h4>
            {g.clues.length > 0 && (
              <p className="text-xs">
                Matching clues by document ·{" "}
                {g.clues.map((c) => c.label + " (" + c.count + ")").join(" · ")}
              </p>
            )}
            {g.best.count > 0 && groups.length > 1 && (
              <div className="text-xs">
                Closest excerpt · {g.best.count} of {g.clues.length} matched clue types together ·{" "}
                {citation(g.best.index)}
              </div>
            )}
            {g.missingClues.length > 0 && (
              <p className="text-xs">
                Clues unseen in these excerpts · {g.missingClues.join(" · ")}
              </p>
            )}
            {g.ocr > 0 && <p className="text-xs">{g.ocr} OCR excerpts require manual review.</p>}
            {g.roleChecks.map((c) => (
              <p key={c.index} className="text-xs">
                {c.cue} · {citation(c.index)}
              </p>
            ))}
            {g.flags > 0 && (
              <p className="text-sm font-medium">
                {g.flags} {g.flags === 1 ? "issue" : "issues"} to check
              </p>
            )}
            {(g.evidence.length > 0 || g.identityIssues.length > 0) && (
              <details>
                <summary className="cursor-pointer font-medium">Compare accounts and dates</summary>
                {g.identityIssues.map((issue) => (
                  <div className="mt-3" key={issue.label}>
                    <strong>Identity unclear · {issue.label}</strong>
                    {issue.entries.map((e, i) => (
                      <p key={i}>
                        {e.quote} {citation(Number(e.sourceId))}
                      </p>
                    ))}
                  </div>
                ))}
                {g.evidence.map((a, i) => (
                  <div key={i} className="mt-3 border-t pt-3 space-y-1">
                    <strong>
                      {a.date && a.date + " · "}
                      {a.label} · {a.kind} · {a.value}
                    </strong>
                    <p className="text-xs">
                      {a.disputed
                        ? "Different values reported"
                        : a.documents > 1 && a.distinct > 1
                          ? "Same value across documents"
                          : "Limited support in these excerpts"}
                    </p>
                    {a.warnings.map((w) => (
                      <p key={w}>{w}</p>
                    ))}
                    {a.missing && <p>Check for a missing {a.missing}.</p>}
                    {a.citations.map((c, j) => (
                      <blockquote key={j} className="border-l-2 pl-3">
                        <p>{c.quote}</p>
                        {citation(Number(c.sourceId))}
                      </blockquote>
                    ))}
                    <p className="text-xs">{a.check}</p>
                  </div>
                ))}
              </details>
            )}
            {g.flags > 0 && (
              <button
                className="inline-flex gap-2 items-center text-xs underline"
                onClick={() => review("Review flagged evidence against original documents")}
              >
                <ListChecks size={14} />
                Review task draft
              </button>
            )}
          </div>
        ))}
    </section>
  );
}
