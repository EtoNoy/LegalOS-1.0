import { useMemo, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { collectFields } from "./draft-fields";

export function FieldPanel({ editor, tab }: { editor: Editor; tab: string }) {
  const { doc, from, to } = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      doc: e.state.doc,
      from: e.state.selection.from,
      to: e.state.selection.to,
    }),
  });
  const {
    headings,
    notes: allNotes,
    links,
    contents,
    bookmarks,
  } = useMemo(() => collectFields(doc), [doc]);
  const [label, setLabel] = useState("");
  const kind = tab === "Endnotes" ? "endnote" : "footnote";
  const notes = allNotes.filter((n) => n.kind === kind);
  const [note, setNote] = useState("");
  const [depth, setDepth] = useState(3);
  const [query, setQuery] = useState("");
  if (tab === "Contents")
    return (
      <div className="review-panel">
        <h4>Automatic table of contents</h4>
        <p>Updates from heading styles. Select any entry to jump to that heading.</p>
        <label>
          Include through{" "}
          <select
            aria-label="Contents depth"
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option value={n} key={n}>
                Heading {n}
              </option>
            ))}
          </select>
        </label>
        <p>{headings.filter((h) => h.level <= depth).length} headings</p>
        {!contents.length && (
          <button
            onClick={() =>
              editor
                .chain()
                .focus()
                .insertContentAt(0, { type: "contents", attrs: { depth } })
                .run()
            }
          >
            Insert at start
          </button>
        )}
        {contents.map((c) => (
          <div key={c.pos}>
            <p>Current depth · {c.depth}</p>
            <button
              onClick={() =>
                editor.view.dispatch(editor.state.tr.setNodeMarkup(c.pos, undefined, { depth }))
              }
            >
              Update depth
            </button>
            <button onClick={() => editor.commands.deleteRange({ from: c.pos, to: c.pos + 1 })}>
              Remove contents
            </button>
          </div>
        ))}
      </div>
    );
  if (tab === "Footnotes" || tab === "Endnotes")
    return (
      <div className="review-panel">
        <h4>{tab}</h4>
        <p>
          Numbered automatically. Notes appear at the end in the editor and browser PDF, and as
          native {kind}s in Word.
        </p>
        <textarea
          aria-label={tab === "Footnotes" ? "Footnote text" : "Endnote text"}
          placeholder="Enter a note"
          maxLength={3000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button
          disabled={!note.trim() || !doc.resolve(to).parent.isTextblock}
          onClick={() => {
            if (
              editor
                .chain()
                .focus()
                .insertContentAt(to, { type: kind, attrs: { note: note.trim() } })
                .run()
            )
              setNote("");
          }}
        >
          Insert {kind}
        </button>
        {notes.map((n, i) => (
          <article key={n.pos + n.note}>
            <button
              onClick={() => editor.chain().focus().setNodeSelection(n.pos).scrollIntoView().run()}
            >
              Go to note {i + 1}
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const value = String(new FormData(e.currentTarget).get("note")).trim();
                if (value)
                  editor.view.dispatch(
                    editor.state.tr.setNodeMarkup(n.pos, undefined, { note: value }),
                  );
              }}
            >
              <textarea
                name="note"
                aria-label={"Edit note " + (i + 1)}
                defaultValue={n.note}
                required
                maxLength={3000}
              />
              <button type="submit">Update note</button>
              <button
                type="button"
                onClick={() =>
                  editor.view.dispatch(
                    editor.state.tr.setNodeMarkup(
                      n.pos,
                      editor.schema.nodes[kind === "footnote" ? "endnote" : "footnote"],
                      { note: n.note },
                    ),
                  )
                }
              >
                Convert to {kind === "footnote" ? "endnote" : "footnote"}
              </button>
              <button
                type="button"
                onClick={() => editor.commands.deleteRange({ from: n.pos, to: n.pos + 1 })}
              >
                Remove note
              </button>
            </form>
          </article>
        ))}
      </div>
    );
  if (tab === "Bookmarks") {
    const here = doc.resolve(from);
    const pos = here.depth ? here.before() : -1;
    const existing = bookmarks.find((b) => b.pos === pos);
    return (
      <div className="review-panel">
        <h4>Bookmarks</h4>
        <p>Mark the current paragraph. Use Cross-reference to insert a link.</p>
        <input
          maxLength={100}
          className="field"
          aria-label="Bookmark name"
          placeholder="Bookmark name"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <button
          disabled={
            !label.trim() ||
            here.parent.type.name !== "paragraph" ||
            bookmarks.some((b) => b.label === label.trim() && b.pos !== pos)
          }
          onClick={() => {
            editor.view.dispatch(
              editor.state.tr.setNodeAttribute(pos, "bookmark", {
                id: existing?.anchor ?? crypto.randomUUID(),
                label: label.trim(),
              }),
            );
            setLabel("");
          }}
        >
          {existing ? "Rename bookmark" : "Add bookmark"}
        </button>
        {bookmarks.map((b) => (
          <article key={b.pos}>
            <button
              onClick={() =>
                editor
                  .chain()
                  .focus()
                  .setTextSelection(b.pos + 1)
                  .scrollIntoView()
                  .run()
              }
            >
              Go to · {b.label}
            </button>
            <button
              onClick={() =>
                editor.view.dispatch(editor.state.tr.setNodeAttribute(b.pos, "bookmark", null))
              }
            >
              Remove bookmark
            </button>
          </article>
        ))}
      </div>
    );
  }
  const targets = [...headings, ...bookmarks];
  const broken = links.filter((l) => targets.filter((h) => h.anchor === l.target).length !== 1);
  return (
    <div className="review-panel">
      <h4>Cross-references</h4>
      <p>
        Place the cursor in a paragraph and choose a heading or bookmark. The reference follows
        renames. Ctrl or Command + click to follow it.
      </p>
      {broken.map((l) => (
        <button
          key={l.pos}
          onClick={() => editor.chain().focus().setNodeSelection(l.pos).scrollIntoView().run()}
        >
          Locate broken reference
        </button>
      ))}
      <input
        type="search"
        className="field"
        placeholder="Filter targets"
        aria-label="Filter targets"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {!targets.length && <p>Apply a heading style to create a target.</p>}
      {targets
        .filter((h) => h.label.toLowerCase().includes(query.toLowerCase()))
        .map((h) => (
          <button
            key={h.pos}
            disabled={from !== to || doc.resolve(from).parent.type.name !== "paragraph"}
            onClick={() => {
              const anchor =
                h.anchor && targets.filter((x) => x.anchor === h.anchor).length === 1
                  ? h.anchor
                  : crypto.randomUUID();
              const tr = editor.state.tr;
              if (h.anchor !== anchor)
                tr.setNodeAttribute(
                  h.pos,
                  h.level ? "anchor" : "bookmark",
                  h.level ? anchor : { id: anchor, label: h.label },
                );
              tr.insert(from, editor.schema.nodes["crossReference"]!.create({ target: anchor }));
              editor.view.dispatch(tr.scrollIntoView());
              editor.commands.focus();
            }}
          >
            Insert · {h.label}
          </button>
        ))}
    </div>
  );
}
