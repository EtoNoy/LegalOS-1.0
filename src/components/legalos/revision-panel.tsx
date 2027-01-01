import { useEffect, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { reviewOf, stamp, decide, setReview, boundary, type Thread } from "./revision-engine";
import { TextChanges } from "./text-changes";
import { useFirm } from "./firm-context";

function Compose({ label, post }: { label: string; post: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) {
          post(text.trim());
          setText("");
        }
      }}
    >
      <textarea
        aria-label={label}
        placeholder={label}
        maxLength={2000}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button disabled={!text.trim()} type="submit">
        {label === "New comment" ? "Post comment" : "Reply"}
      </button>
    </form>
  );
}
export function RevisionPanel({ editor, comments }: { editor: Editor; comments: boolean }) {
  const { doc, from, to } = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      doc: e.state.doc,
      from: e.state.selection.from,
      to: e.state.selection.to,
    }),
  });
  const r = reviewOf(doc);
  const describe = (node: typeof doc) =>
    node.textBetween(0, node.content.size, "\n", (leaf) => {
      switch (leaf.type.name) {
        case "footnote":
        case "endnote":
          return "[" + leaf.type.name + ": " + leaf.attrs["note"] + "]";
        case "image":
          return "[Picture: " + leaf.attrs["alt"] + "]";
        case "crossReference":
          return "[Cross-reference]";
        case "contents":
          return "[Contents to level " + leaf.attrs["depth"] + "]";
        case "pageBreak":
          return "[Page break]";
        default:
          return "\n";
      }
    });
  const firm = useFirm(),
    name = firm.profile?.full_name || firm.userId?.slice(0, 8) || "Reviewer";
  const [filter, setFilter] = useState("");
  const [resolved, showResolved] = useState(false);
  const [order, setOrder] = useState("document");
  const [category, setCategory] = useState("");
  const [author, setAuthor] = useState("");
  const [confirm, setConfirm] = useState<boolean>();
  useEffect(() => setConfirm(undefined), [doc]);
  function update(index: number, thread: Thread | null) {
    setReview(editor, {
      ...r,
      threads: r.threads.flatMap((t, i) => (i !== index ? [t] : thread ? [thread] : [])),
    });
  }
  if (comments)
    return (
      <div className="review-panel">
        <h4>Comments · {r.threads.filter((t) => !t.resolved).length} open</h4>
        <p>
          {from === to
            ? "Comment on this draft or select text first."
            : "On “" + doc.textBetween(from, to, " ").slice(0, 100) + "”"}
        </p>
        <Compose
          label="New comment"
          post={(text) =>
            setReview(editor, {
              ...r,
              threads: [
                {
                  from: from === to ? 0 : from,
                  to: from === to ? 0 : to,
                  quote: doc.textBetween(from, to, " ").slice(0, 300),
                  resolved: false,
                  messages: [{ ...stamp(name), text }],
                },
                ...r.threads,
              ],
            })
          }
        />
        <input
          type="search"
          className="field"
          aria-label="Search comments"
          placeholder="Search comments or author"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <label>
          <input
            type="checkbox"
            checked={resolved}
            onChange={(e) => showResolved(e.target.checked)}
          />{" "}
          Show resolved
        </label>
        {r.threads.map((t, i) =>
          (!resolved && t.resolved) ||
          ![t.quote, ...t.messages.map((m) => m.by + " " + m.text)]
            .join(" ")
            .toLowerCase()
            .includes(filter.trim().toLowerCase()) ? null : (
            <article key={t.messages[0]!.at}>
              {t.from < t.to && t.to <= doc.content.size ? (
                <button
                  onClick={() =>
                    editor
                      .chain()
                      .focus()
                      .setTextSelection({ from: t.from, to: t.to })
                      .scrollIntoView()
                      .run()
                  }
                >
                  Go to text · {t.quote}
                </button>
              ) : (
                <small>{t.quote ? "Detached · " + t.quote : "Document comment"}</small>
              )}
              {t.messages.map((m, j) => (
                <div key={j}>
                  <small>
                    {m.by} · {new Date(m.at).toLocaleString()}
                  </small>
                  <p>{m.text}</p>
                </div>
              ))}
              {!t.resolved && (
                <Compose
                  label="Write a reply"
                  post={(text) =>
                    update(i, { ...t, messages: [...t.messages, { ...stamp(name), text }] })
                  }
                />
              )}
              <button onClick={() => update(i, { ...t, resolved: !t.resolved })}>
                {t.resolved ? "Reopen" : "Resolve"}
              </button>
              <button
                onClick={() => {
                  if (
                    window.confirm(
                      "Remove this thread from the current draft? Earlier versions retain it.",
                    )
                  )
                    update(i, null);
                }}
              >
                Delete thread
              </button>
            </article>
          ),
        )}
      </div>
    );
  return (
    <div className="review-panel">
      <h4>Changes · {r.changes.length} pending</h4>
      {r.tracking && !!r.changes.length && (
        <p>Accept or reject pending changes before stopping tracking.</p>
      )}
      <p>
        Review adjacent edited blocks together. Page settings, comments and evidence links are
        separate. Exports use the current text without review markup.
      </p>
      <button
        aria-pressed={r.tracking}
        disabled={r.tracking && !!r.changes.length}
        onClick={() => setReview(editor, { ...r, tracking: !r.tracking })}
      >
        {r.tracking ? "Stop tracking" : "Start tracking"}
      </button>
      {!!r.changes.length && (
        <>
          <label>
            Reviewer{" "}
            <select className="field" value={author} onChange={(e) => setAuthor(e.target.value)}>
              <option value="">Everyone</option>
              {Array.from(new Set(r.changes.map((c) => c.by))).map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <select
            className="field"
            aria-label="Change order"
            value={order}
            onChange={(e) => setOrder(e.target.value)}
          >
            <option value="document">Document order</option>
            <option value="old">Oldest first</option>
            <option value="new">Newest first</option>
          </select>
          <select
            className="field"
            aria-label="Change category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All changes</option>
            <option>Inserted blocks</option>
            <option>Deleted blocks</option>
            <option>Rewritten text</option>
            <option>Formatting or structure</option>
          </select>
          {author || category ? (
            <button
              onClick={() => {
                setAuthor("");
                setCategory("");
              }}
            >
              Show all changes
            </button>
          ) : confirm === undefined ? (
            <>
              <button onClick={() => setConfirm(false)}>Accept all</button>
              <button onClick={() => setConfirm(true)}>Reject all</button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  decide(editor, confirm);
                  setConfirm(undefined);
                }}
              >
                Confirm {confirm ? "rejection" : "acceptance"} of {r.changes.length}
              </button>
              <button onClick={() => setConfirm(undefined)}>Cancel</button>
            </>
          )}
          {r.changes
            .map((c, i) => ({ c, i }))
            .sort((a, b) =>
              order === "document"
                ? a.i - b.i
                : (order === "new" ? -1 : 1) * a.c.at.localeCompare(b.c.at),
            )
            .map(({ c, i }) => {
              if (author && author !== c.by) return null;
              const start = boundary(doc, c.index),
                end = boundary(doc, c.index + c.count);
              const before = describe(
                doc.type.create(
                  null,
                  c.before.map((n) => doc.type.schema.nodeFromJSON(n)),
                ),
              );
              const after = describe(doc.cut(start, end));
              const kind = !c.count
                ? "Deleted blocks"
                : !c.before.length
                  ? "Inserted blocks"
                  : before === after
                    ? "Formatting or structure"
                    : "Rewritten text";
              if (category && category !== kind) return null;
              return (
                <article key={i}>
                  <small>
                    {kind} · {c.by} · {new Date(c.at).toLocaleString()}
                  </small>
                  <button
                    onClick={() =>
                      editor
                        .chain()
                        .focus()
                        .setTextSelection(Math.min(doc.content.size, start + 1))
                        .scrollIntoView()
                        .run()
                    }
                  >
                    Go to change {i + 1}
                  </button>
                  <TextChanges before={before} after={after} />
                  <button onClick={() => decide(editor, false, i)}>Accept</button>
                  <button onClick={() => decide(editor, true, i)}>Reject</button>
                </article>
              );
            })}
        </>
      )}
    </div>
  );
}
