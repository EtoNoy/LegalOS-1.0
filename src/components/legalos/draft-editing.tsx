import { useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { closeHistory } from "@tiptap/pm/history";
import type { Mark, Node } from "@tiptap/pm/model";
import { draftBody, sizes } from "@/lib/legalos/drafts";

function changeCase(editor: Editor, mode: string) {
  const {
    doc,
    selection: { from, to },
  } = editor.state;
  if (from === to) return false;
  const changes: { start: number; end: number; text: string; marks: readonly Mark[] }[] = [];
  let first = true;
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.isTextblock) first = true;
    if (!node.isText || !node.text) return;
    const start = Math.max(from, pos),
      end = Math.min(to, pos + node.nodeSize);
    const raw = node.text.slice(start - pos, end - pos);
    let text = "";
    for (const ch of raw) {
      const lower = ch.toLowerCase(),
        upper = ch.toUpperCase();
      text +=
        mode === "upper"
          ? upper
          : mode === "lower"
            ? lower
            : mode === "toggle"
              ? ch === upper
                ? lower
                : upper
              : first
                ? upper
                : lower;
      if (upper !== lower) first = false;
      if (mode === "title" ? /\s|[-–—]/u.test(ch) : /[.!?]/u.test(ch)) first = true;
    }
    if (text !== raw) changes.push({ start, end, text, marks: node.marks });
  });
  const tr = closeHistory(editor.state.tr);
  for (const c of changes.reverse())
    tr.replaceWith(c.start, c.end, doc.type.schema.text(c.text, c.marks));
  if (!draftBody.safeParse(tr.doc.toJSON()).success) return false;
  tr.setSelection(TextSelection.create(tr.doc, from, tr.mapping.map(to, 1)));
  editor.view.dispatch(tr);
  editor.view.dispatch(closeHistory(editor.state.tr));
  editor.commands.focus();
  return true;
}
export function EditingTools({ editor }: { editor: Editor }) {
  const { empty, size } = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      empty: e.state.selection.empty,
      size: e.getAttributes("textStyle")["fontSize"] ?? "12pt",
    }),
  });
  const [paint, setPaint] = useState<readonly Mark[]>();
  const steps = Array.from(new Set([...sizes, "144pt", size])).sort(
    (a, b) => parseFloat(a) - parseFloat(b),
  );
  const index = steps.indexOf(size);
  function painter() {
    const { selection, doc } = editor.state;
    if (!paint) {
      setPaint(doc.resolve(selection.from).nodeAfter?.marks ?? selection.$from.marks());
      return;
    }
    if (selection.empty) return;
    const tr = editor.state.tr.removeMark(selection.from, selection.to);
    for (const mark of paint) tr.addMark(selection.from, selection.to, mark);
    editor.view.dispatch(tr);
    setPaint(undefined);
    editor.commands.focus();
  }
  return (
    <div data-group="Editing">
      <button
        aria-label="Shrink font"
        disabled={index <= 0}
        onClick={() =>
          editor
            .chain()
            .focus()
            .setFontSize(steps[index - 1]!)
            .run()
        }
      >
        A−
      </button>
      <button
        aria-label="Grow font"
        disabled={index >= steps.length - 1}
        onClick={() =>
          editor
            .chain()
            .focus()
            .setFontSize(steps[index + 1]!)
            .run()
        }
      >
        A+
      </button>
      <select
        title={empty ? "Select text to change its case" : "Change case"}
        aria-label="Change case"
        value=""
        disabled={empty}
        onChange={(e) => changeCase(editor, e.target.value)}
      >
        <option value="" disabled>
          Aa
        </option>
        <option value="sentence">Sentence case</option>
        <option value="lower">lowercase</option>
        <option value="upper">UPPERCASE</option>
        <option value="title">Capitalize Each Word</option>
        <option value="toggle">tOGGLE cASE</option>
      </select>
      <button
        aria-pressed={!!paint}
        disabled={!!paint && empty}
        onClick={painter}
        title="Copy character formatting, select other text, then apply"
      >
        {paint ? "Apply formatting" : "Format painter"}
      </button>
      {paint && <button onClick={() => setPaint(undefined)}>Cancel</button>}
    </div>
  );
}
function statistics(doc: Node, from = 0, to = doc.content.size) {
  const text = doc.textBetween(from, to, "\n", " ");
  let paragraphs = 0,
    tables = 0,
    images = 0,
    headings = 0;
  doc.nodesBetween(from, to, (node) => {
    if (node.isTextblock) paragraphs++;
    if (node.type.name === "heading") headings++;
    if (node.type.name === "table") tables++;
    if (node.type.name === "image") images++;
  });
  return {
    Words: text.match(/\S+/gu)?.length ?? 0,
    "Characters including spaces": Array.from(text.replace(/\n/g, "")).length,
    "Characters excluding spaces": Array.from(text.replace(/\s/g, "")).length,
    Paragraphs: paragraphs,
    Headings: headings,
    Tables: tables,
    Images: images,
  };
}
export function WordCount({ editor, words }: { editor: Editor; words: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const { doc, selection } = editor.state;
  const count = open ? statistics(doc) : null;
  const selected = open && !selection.empty ? statistics(doc, selection.from, selection.to) : null;
  return (
    <>
      <button
        title="Document statistics"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        {words} {words === 1 ? "word" : "words"}
      </button>
      <dialog
        className="draft-count"
        aria-label="Document statistics"
        ref={dialog}
        onClose={() => setOpen(false)}
      >
        <h3>Document statistics</h3>
        {count && (
          <table>
            <thead>
              <tr>
                <th>Measure</th>
                {selected && <th>Selection</th>}
                <th>Document</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(count).map(([name, n]) => (
                <tr key={name}>
                  <td>{name}</td>
                  {selected && <td>{selected[name as keyof typeof count]}</td>}
                  <td>{n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <button onClick={() => dialog.current?.close()}>Close</button>
      </dialog>
    </>
  );
}

export function ListOptions({ editor }: { editor: Editor }) {
  const { pos, depth } = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { $from } = e.state.selection;
      let pos = -1,
        depth = 0;
      for (let i = 1; i <= $from.depth; i++) {
        if (["orderedList", "bulletList"].includes($from.node(i).type.name)) {
          pos = $from.before(i);
          depth++;
        }
      }
      return { pos, depth, doc: e.state.doc };
    },
  });
  if (pos < 0) return null;
  const node = editor.state.doc.nodeAt(pos);
  if (!node) return null;
  function change(attrs: Record<string, string | number>) {
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(pos, undefined, { ...node!.attrs, ...attrs }),
    );
    editor.commands.focus();
  }
  return (
    <div data-group="List level">
      {node.type.name === "orderedList" && (
        <>
          <select
            aria-label="Numbering style"
            value={node.attrs["type"] ?? "1"}
            onChange={(e) => change({ type: e.target.value })}
          >
            {["1", "a", "A", "i", "I"].map((type, i) => (
              <option key={type} value={type}>
                {["1. 2. 3.", "a. b. c.", "A. B. C.", "i. ii. iii.", "I. II. III."][i]}
              </option>
            ))}
          </select>
          <form
            key={pos + "-" + node.attrs["start"]}
            onSubmit={(e) => {
              e.preventDefault();
              change({ start: Number(new FormData(e.currentTarget).get("start")) });
            }}
          >
            <label>
              Start at{" "}
              <input
                aria-label="Start at"
                style={{ width: "5rem" }}
                type="number"
                name="start"
                required
                min={0}
                max={999999}
                defaultValue={node.attrs["start"]}
              />
            </label>
            <button type="submit">Set</button>
          </form>
        </>
      )}
      <button
        disabled={!editor.can().liftListItem("listItem")}
        onClick={() => editor.chain().focus().liftListItem("listItem").run()}
      >
        Promote
      </button>
      <button
        disabled={depth >= 9 || !editor.can().sinkListItem("listItem")}
        onClick={() => editor.chain().focus().sinkListItem("listItem").run()}
      >
        Demote
      </button>
    </div>
  );
}
