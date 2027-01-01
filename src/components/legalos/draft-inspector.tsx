import { useEditorState, type Editor } from "@tiptap/react";
import { reviewOf } from "./revision-engine";
import { collectFields } from "./draft-fields";
import { accessChecks } from "@/lib/legalos/draft-index";
import { scanDraft } from "@/lib/legalos/draft-review";
import { draftBody } from "@/lib/legalos/drafts";
export function DraftInspector({ editor, show }: { editor: Editor; show: (tab: string) => void }) {
  const doc = useEditorState({ editor, selector: ({ editor: e }) => e.state.doc });
  const review = reviewOf(doc);
  const { headings, bookmarks, links, notes } = collectFields(doc);
  const targets = [...headings, ...bookmarks];
  const broken = links.filter((l) => targets.filter((t) => t.anchor === l.target).length !== 1);
  const parsed = draftBody.safeParse(doc.toJSON());
  const bytes = parsed.success ? new TextEncoder().encode(JSON.stringify(parsed.data)).length : 0;
  const rows: [string, number, string][] = [
    ["Pending change groups", review.changes.length, "Changes"],
    ["Open comments", review.threads.filter((t) => !t.resolved).length, "Comments"],
    ["Broken references", broken.length, "Cross-references"],
    ["Possible text issues", scanDraft(doc).length, "Checks"],
    ["Accessibility prompts", accessChecks(doc).length, "Accessibility"],
    ["Linked evidence", doc.attrs["sources"]?.length ?? 0, "Checks"],
    ["Footnotes", notes.filter((n) => n.kind === "footnote").length, "Footnotes"],
    ["Endnotes", notes.filter((n) => n.kind === "endnote").length, "Endnotes"],
  ];
  return (
    <div className="review-panel">
      <h4>Before sharing</h4>
      <p>
        Word, PDF and text use the current edits, including pending changes. Comments and deleted
        text stay in LegalOS.
      </p>
      {rows.map(([label, total, tab]) => (
        <div key={label}>
          <button onClick={() => show(tab)}>
            {label} · {total}
          </button>
        </div>
      ))}
      <article>
        <strong>Draft storage</strong>
        {parsed.success ? (
          <>
            <progress max={240000} value={bytes} />
            <p>{bytes.toLocaleString()} of 240,000 bytes</p>
          </>
        ) : (
          <p role="alert">
            This draft exceeds a save limit or contains unsupported formatting. Undo your last edit
            or reduce its size before leaving.
          </p>
        )}
      </article>
      <p>
        Check sensitive information, source accuracy and final pagination before filing. These
        checks cannot confirm redactions.
      </p>
    </div>
  );
}
