import { useEffect, useMemo, useState } from "react";
import { Extension, type Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node } from "@tiptap/pm/model";
import { closeHistory } from "@tiptap/pm/history";
import { draftBody } from "@/lib/legalos/drafts";

type Range = { from: number; to: number };
const key = new PluginKey<DecorationSet>("draftFind");
export const FindHighlights = Extension.create({
  name: "draftFind",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            return tr.getMeta(key) ?? (tr.docChanged ? DecorationSet.empty : old);
          },
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ];
  },
});
function findRanges(doc: Node, q: string, exact: boolean, whole: boolean, scope?: Range) {
  const result: Range[] = [];
  if (!q) return result;
  const literal = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const word = "[\\p{L}\\p{N}\\p{M}_]";
  const pattern = new RegExp(
    whole ? "(?<!" + word + ")" + literal + "(?!" + word + ")" : literal,
    exact ? "gu" : "giu",
  );
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    let run = "",
      base = pos + 1;
    function flush() {
      for (const match of run.matchAll(pattern)) {
        const from = base + match.index!,
          to = from + match[0].length;
        if (!scope || (from >= scope.from && to <= scope.to)) result.push({ from, to });
      }
      run = "";
    }
    node.forEach((child, offset) => {
      if (child.isText) run += child.text;
      else {
        flush();
        base = pos + 1 + offset + child.nodeSize;
      }
    });
    flush();
    return false;
  });
  return result;
}
export function DraftFind({ editor }: { editor: Editor }) {
  const [query, setQuery] = useState(""),
    [replacement, setReplacement] = useState("");
  const [exact, setExact] = useState(false),
    [whole, setWhole] = useState(false);
  const [scope, setScope] = useState<Range>();
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);
  const { doc, from, to } = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      doc: e.state.doc,
      from: e.state.selection.from,
      to: e.state.selection.to,
    }),
  });
  const hits = useMemo(
    () => findRanges(doc, query, exact, whole, scope),
    [doc, query, exact, whole, scope],
  );
  const selected = hits.findIndex((r) => r.from === from && r.to === to);
  useEffect(() => {
    setConfirm(false);
    setMessage("");
  }, [hits, replacement]);
  useEffect(() => {
    if (editor.isDestroyed || editor.state.doc !== doc) return;
    const marks = hits
      .slice(0, 2000)
      .map((r) => Decoration.inline(r.from, r.to, { class: "draft-hit" }));
    editor.view.dispatch(
      editor.state.tr.setMeta(key, DecorationSet.create(doc, marks)).setMeta("addToHistory", false),
    );
    return () => {
      if (!editor.isDestroyed)
        editor.view.dispatch(
          editor.state.tr.setMeta(key, DecorationSet.empty).setMeta("addToHistory", false),
        );
    };
  }, [editor, doc, hits]);
  useEffect(() => {
    const reset = () => {
      if (scope) {
        setScope(undefined);
        setQuery("");
      }
    };
    editor.on("update", reset);
    return () => {
      editor.off("update", reset);
    };
  }, [editor, scope]);
  function move(back = false) {
    if (!hits.length) return;
    const hit = back
      ? ([...hits].reverse().find((r) => r.to <= from) ?? hits[hits.length - 1])
      : (hits.find((r) => r.from >= to) ?? hits[0]);
    if (!hit) return;
    editor.chain().setTextSelection(hit).scrollIntoView().run();
    setMessage("");
  }
  function replace(all: boolean) {
    if (editor.state.doc !== doc || !hits.length) return;
    if (!all && selected < 0) {
      move();
      return;
    }
    const changes = all ? hits : [hits[selected]!];
    const tr = closeHistory(editor.state.tr);
    for (const { from: a, to: b } of [...changes].reverse()) {
      if (replacement)
        tr.replaceWith(a, b, doc.type.schema.text(replacement, doc.resolve(a).nodeAfter?.marks));
      else tr.delete(a, b);
    }
    if (!draftBody.safeParse(tr.doc.toJSON()).success) {
      setMessage("Change exceeds draft limits. Try a smaller selection.");
      return;
    }
    editor.view.dispatch(tr);
    editor.view.dispatch(closeHistory(editor.state.tr));
    setConfirm(false);
  }
  return (
    <div className="draft-search-tools">
      <div>
        <input
          aria-label="Find text"
          placeholder="Find text"
          maxLength={500}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              move(e.shiftKey);
            }
          }}
        />
        <button disabled={!hits.length} onClick={() => move(true)}>
          Previous
        </button>
        <button disabled={!hits.length} onClick={() => move()}>
          Find next
        </button>
        <span aria-live="polite">
          {message ||
            (query
              ? hits.length
                ? (selected >= 0 ? selected + 1 + " of " : "") +
                  hits.length +
                  " matches" +
                  (hits.length > 2000 ? " · first 2,000 highlighted" : "")
                : "No matches"
              : "")}
        </span>
      </div>
      <div>
        <input
          aria-label="Replace with"
          placeholder="Replace with"
          maxLength={500}
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
        />
        <button disabled={!hits.length} onClick={() => replace(false)}>
          Replace
        </button>
        {confirm ? (
          <>
            <button onClick={() => replace(true)}>
              {replacement ? "Replace" : "Delete"} {hits.length} matches?
            </button>
            <button onClick={() => setConfirm(false)}>Cancel</button>
          </>
        ) : (
          <button disabled={!hits.length || hits.length > 2000} onClick={() => setConfirm(true)}>
            Replace all
          </button>
        )}
      </div>
      <div>
        <label>
          <input type="checkbox" checked={exact} onChange={(e) => setExact(e.target.checked)} />
          Match case
        </label>
        <label>
          <input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} />
          Whole words
        </label>
        <label title="Selection scope resets after editing">
          <input
            type="checkbox"
            checked={!!scope}
            disabled={!scope && from === to}
            onChange={(e) => setScope(e.target.checked ? { from, to } : undefined)}
          />
          Selection only
        </label>
      </div>
    </div>
  );
}
