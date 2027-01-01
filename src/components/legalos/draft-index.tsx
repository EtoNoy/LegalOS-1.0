import { useMemo, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { indexReferences, accessChecks } from "@/lib/legalos/draft-index";

export function DraftIndex({ editor, access }: { editor: Editor; access: boolean }) {
  const doc = useEditorState({ editor, selector: ({ editor: e }) => e.state.doc });
  const refs = useMemo(() => (access ? [] : indexReferences(doc)), [doc, access]);
  const issues = useMemo(() => (access ? accessChecks(doc) : []), [doc, access]);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const hits = refs.filter(
    (r) => (!kind || r.kind === kind) && r.text.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const [page, setPage] = useState(0);
  const offset = Math.min(page, Math.max(0, Math.ceil(hits.length / 40) - 1)) * 40;
  if (access)
    return (
      <div className="draft-outline">
        <h4>Accessibility checks</h4>
        <p>
          Review headings, table headers and picture descriptions. Check reading order and contrast
          separately.
        </p>
        {!issues.length && <p>No issues found by these checks.</p>}
        {issues.map((i) => (
          <button
            key={i.pos + i.text}
            onClick={() => {
              const chain = editor.chain().focus();
              if (i.block) chain.setNodeSelection(i.pos);
              else chain.setTextSelection(i.pos);
              chain.scrollIntoView().run();
            }}
          >
            {i.text}
          </button>
        ))}
      </div>
    );
  return (
    <div className="draft-outline">
      <h4>Reference index</h4>
      <p>
        Possible references in document order. Check each against the original authority or exhibit.
      </p>
      <input
        type="search"
        className="field"
        aria-label="Search references"
        placeholder="Search references"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setPage(0);
        }}
      />
      <select
        aria-label="Reference type"
        className="field"
        value={kind}
        onChange={(e) => {
          setKind(e.target.value);
          setPage(0);
        }}
      >
        <option value="">All references</option>
        {Array.from(new Set([...refs.map((r) => r.kind), kind]))
          .filter(Boolean)
          .map((k) => (
            <option key={k}>{k}</option>
          ))}
      </select>
      <p role="status">
        {hits.length
          ? offset + 1 + "–" + Math.min(offset + 40, hits.length) + " of " + hits.length
          : "No matching references"}
      </p>
      {offset > 0 && <button onClick={() => setPage(offset / 40 - 1)}>Previous references</button>}
      {hits.slice(offset, offset + 40).map((r) => (
        <button
          key={r.kind + r.from}
          onClick={() =>
            editor
              .chain()
              .focus()
              .setTextSelection({ from: r.from, to: r.to })
              .scrollIntoView()
              .run()
          }
        >
          <small>{r.kind} · </small>
          {r.text}
        </button>
      ))}
      {offset + 40 < hits.length && (
        <button onClick={() => setPage(offset / 40 + 1)}>More references</button>
      )}
    </div>
  );
}
