import { useEffect, useRef, useState } from "react";
import { Link, useBlocker } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { EditorContent, useEditor, type Editor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Button } from "@/components/ui/button";
import { useFirm } from "./firm-context";
import { getFirmMatterDirectory } from "@/lib/legalos/firm.functions";
import { proposeDraft, readWorkingDraft, saveWorkingDraft } from "@/lib/legalos/drafts.functions";
import { draftBody, type DraftBody, type Head } from "@/lib/legalos/drafts";
import "./drafting.css";

type Scope = { firmId: string; matterId: string };
const blank: DraftBody = { type: "doc", content: [{ type: "paragraph" }] };
export function Drafting({ matter }: { matter: string | undefined }) {
  const { firm, role, userId } = useFirm();
  if (!firm || !(role === "owner" || role === "solicitor"))
    return <p>Choose a firm with owner or solicitor access to draft documents.</p>;
  return (
    <div key={[userId, firm.id, matter].join("-")} className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Drafting</h2>
          <p className="text-sm text-muted-foreground">
            Working copies are shared with authorised matter lawyers and owners.
          </p>
        </div>
        {matter && (
          <Link to="/drafting" search={{}} className="text-link">
            Change matter
          </Link>
        )}
      </header>
      {matter ? <Library firmId={firm.id} matterId={matter} /> : <Picker firmId={firm.id} />}
    </div>
  );
}
function Picker({ firmId }: { firmId: string }) {
  const list = useServerFn(getFirmMatterDirectory);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState<Awaited<ReturnType<typeof list>>>();
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    setPage(undefined);
    setError(false);
    const t = setTimeout(
      () =>
        void list({ data: { firmId, offset, limit: 20, search }, signal: ctl.signal })
          .then((v) => {
            if (!ctl.signal.aborted) setPage(v);
          })
          .catch(() => {
            if (!ctl.signal.aborted) setError(true);
          }),
      200,
    );
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [firmId, offset, search, list]);
  return (
    <section className="rounded-xl border bg-card p-5 space-y-3">
      <h3 className="font-semibold">Choose a matter</h3>
      <input
        className="field w-full"
        type="search"
        aria-label="Find a matter"
        placeholder="Search by client, reference or matter"
        value={search}
        maxLength={200}
        onChange={(e) => {
          setOffset(0);
          setSearch(e.target.value);
        }}
      />
      {error
        ? "Unable to load matters."
        : !page
          ? "Loading matters…"
          : !page.matters.length
            ? "No matching matters."
            : page.matters.map((m) => (
                <Link
                  key={m.id}
                  className="block border-t pt-3 text-link"
                  to="/drafting"
                  search={{ matter: m.id }}
                >
                  {m.reference} · {m.title}
                </Link>
              ))}
      {offset > 0 && (
        <Button variant="outline" onClick={() => setOffset(offset - 20)}>
          Previous
        </Button>
      )}
      {page && page.total > offset + 20 && (
        <Button variant="outline" onClick={() => setOffset(offset + 20)}>
          Next
        </Button>
      )}
    </section>
  );
}
type Working = { id: string; revision: number; title: string; body: DraftBody };
function Library(scope: Scope) {
  const read = useServerFn(readWorkingDraft);
  const [heads, setHeads] = useState<Head[]>([]);
  const [destination, setDestination] = useState<string | null>(null);
  const [current, setCurrent] = useState<Working>();
  const [status, setStatus] = useState("Loading drafts…");
  const [reload, setReload] = useState(0);
  const [label, setLabel] = useState("");
  const { firmId, matterId } = scope;
  useEffect(() => {
    const ctl = new AbortController();
    setStatus("Loading drafts…");
    void read({ data: { firmId, matterId }, signal: ctl.signal })
      .then((v) => {
        if (!ctl.signal.aborted) {
          setHeads(v.heads);
          setDestination(v.destination);
          setLabel(v.matter);
          setStatus("");
        }
      })
      .catch(() => {
        if (!ctl.signal.aborted) setStatus("Unable to open this matter. Check your access.");
      });
    return () => ctl.abort();
  }, [firmId, matterId, reload, read]);
  async function open(draft: string) {
    setStatus("Opening draft…");
    try {
      const { record } = await read({ data: { ...scope, draft } });
      if (!record) throw Error();
      setCurrent({ id: draft, ...record });
      setStatus("");
    } catch {
      setStatus("Draft unavailable. Check access and retry.");
    }
  }
  if (status) return <p role="status">{status}</p>;
  return (
    <section className="space-y-3">
      <h3 className="font-medium break-words">{label}</h3>
      {current ? (
        <WritingDesk
          scope={scope}
          initial={current}
          destination={destination}
          close={() => {
            setCurrent(undefined);
            setReload((n) => n + 1);
          }}
        />
      ) : (
        <div className="rounded-xl border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">Matter drafts</h3>
            <Button
              onClick={() =>
                setCurrent({
                  id: crypto.randomUUID(),
                  title: "Untitled draft",
                  revision: 0,
                  body: blank,
                })
              }
            >
              New draft
            </Button>
          </div>
          {!heads.length && (
            <p>Start a new draft to write from scratch or generate a proposal with AI.</p>
          )}
          {heads.map((h) => (
            <button
              className="w-full text-left border-t pt-3 block"
              key={h.draft}
              onClick={() => open(h.draft)}
            >
              <strong className="block break-words">{h.title}</strong>
              <span className="text-sm text-muted-foreground">
                Version {h.revision} · {new Date(h.saved).toLocaleString("en-AU")}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
export function WritingDesk({
  scope,
  initial,
  destination,
  close,
}: {
  scope: Scope;
  initial: Working;
  destination: string | null;
  close: () => void;
}) {
  const save = useServerFn(saveWorkingDraft);
  const load = useServerFn(readWorkingDraft);
  const [title, setTitle] = useState(initial.title);
  const [revision, setRevision] = useState(initial.revision);
  const [state, setState] = useState<"ready" | "saving" | "error" | "conflict">("ready");
  const [change, setChange] = useState(0);
  const [saved, setSaved] = useState(0);
  const [history, setHistory] = useState<Working>();
  const [historyError, setHistoryError] = useState(false);
  const id = useRef(initial.id);
  const busy = useRef(false);
  const dirty = change !== saved;
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2] },
        link: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        blockquote: false,
        trailingNode: false,
      }),
    ],
    content: initial.body as JSONContent,
    editorProps: {
      attributes: { "aria-label": "Draft content", role: "textbox", "aria-multiline": "true" },
    },
    onUpdate: () => setChange((n) => n + 1),
  });
  useBlocker({
    shouldBlockFn: () => dirty && !window.confirm("Leave without saving your latest edits?"),
    enableBeforeUnload: dirty,
  });
  async function persist(copy = false) {
    if (!editor || busy.current || !title.trim()) return;
    busy.current = true;
    setState("saving");
    if (copy) {
      id.current = crypto.randomUUID();
      setRevision(0);
    }
    try {
      const result = await save({
        data: {
          ...scope,
          draft: id.current,
          expected: copy ? 0 : revision,
          title: title.trim(),
          body: draftBody.parse(editor.getJSON()),
        },
      });
      if (result.conflict) {
        setState("conflict");
        return;
      }
      setRevision(result.revision);
      setSaved(change);
      setState("ready");
    } catch {
      setState("error");
    } finally {
      busy.current = false;
    }
  }
  const persistRef = useRef(persist);
  persistRef.current = persist;
  useEffect(() => {
    if (!dirty || state !== "ready" || !title.trim()) return;
    const t = setTimeout(() => void persistRef.current(), 1800);
    return () => clearTimeout(t);
  }, [change, dirty, state, title]);
  async function previous(version: number) {
    setHistoryError(false);
    try {
      const { record } = await load({ data: { ...scope, draft: id.current, revision: version } });
      if (!record) throw Error();
      setHistory({ id: id.current, ...record });
    } catch {
      setHistoryError(true);
    }
  }
  if (!editor) return <p>Starting editor…</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <Button
          variant="outline"
          size="sm"
          disabled={state === "saving"}
          onClick={() => {
            if (!dirty || window.confirm("Discard unsaved changes?")) close();
          }}
        >
          All drafts
        </Button>
        <input
          className="field min-w-0 flex-1"
          aria-label="Draft title"
          value={title}
          maxLength={160}
          onChange={(e) => {
            setTitle(e.target.value);
            setChange((n) => n + 1);
          }}
        />
        <span role="status" className="text-sm">
          {!title.trim()
            ? "Enter a title"
            : state === "saving"
              ? "Saving…"
              : state === "error"
                ? "Save failed. Check access and document size."
                : state === "conflict"
                  ? "Another revision was saved. Keep your edits as a separate draft."
                  : dirty
                    ? "Unsaved changes"
                    : revision
                      ? "Saved · v" + revision
                      : "New draft"}
        </span>
        <Button
          size="sm"
          disabled={!title.trim() || state === "saving" || (!dirty && revision > 0)}
          onClick={() => persist(state === "conflict")}
        >
          {state === "conflict" ? "Save as copy" : "Save"}
        </Button>
        {revision > 1 && (
          <Button size="sm" variant="outline" onClick={() => previous(revision - 1)}>
            History
          </Button>
        )}
      </div>
      {historyError && <p role="alert">Version unavailable.</p>}
      {history && (
        <section className="rounded-lg border p-4 space-y-2">
          <strong>
            {history.title} · v{history.revision}
          </strong>
          <div className="whitespace-pre-wrap break-words max-h-60 overflow-y-auto">
            {history.body.content
              .map((block) =>
                block.content?.map((n) => (n.type === "text" ? n.text : "\n")).join(""),
              )
              .join("\n")}
          </div>
          <div className="flex flex-wrap gap-2">
            {history.revision > 1 && (
              <Button variant="outline" onClick={() => previous(history.revision - 1)}>
                Older
              </Button>
            )}
            {history.revision < revision - 1 && (
              <Button variant="outline" onClick={() => previous(history.revision + 1)}>
                Newer
              </Button>
            )}
            <Button
              disabled={dirty || state !== "ready"}
              onClick={() => {
                editor.commands.setContent(history.body as JSONContent);
                setTitle(history.title);
                setChange((n) => n + 1);
                setHistory(undefined);
              }}
            >
              Restore as new version
            </Button>
            <Button variant="outline" onClick={() => setHistory(undefined)}>
              Close history
            </Button>
          </div>
        </section>
      )}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_19rem] items-start">
        <div className="rounded-xl overflow-hidden border bg-card min-w-0">
          <div className="flex flex-wrap items-center gap-1 border-b bg-muted/40 p-2">
            {(
              [
                ["Heading", () => editor.chain().focus().toggleHeading({ level: 1 }).run()],
                ["Subheading", () => editor.chain().focus().toggleHeading({ level: 2 }).run()],
                ["Bold", () => editor.chain().focus().toggleBold().run()],
                ["Italic", () => editor.chain().focus().toggleItalic().run()],
                ["Underline", () => editor.chain().focus().toggleUnderline().run()],
                ["Strike", () => editor.chain().focus().toggleStrike().run()],
                ["Undo", () => editor.chain().focus().undo().run()],
                ["Redo", () => editor.chain().focus().redo().run()],
              ] as const
            ).map(([label, act]) => (
              <Button size="sm" variant="ghost" key={label} onClick={act}>
                {label}
              </Button>
            ))}
          </div>
          <EditorContent editor={editor} className="legal-paper" />
        </div>
        <Assistant editor={editor} scope={scope} destination={destination} />
      </div>
    </div>
  );
}

function Assistant({
  scope,
  editor,
  destination,
}: {
  scope: Scope;
  editor: Editor;
  destination: string | null;
}) {
  const propose = useServerFn(proposeDraft);
  const [instruction, setInstruction] = useState("");
  const [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [suggestion, setSuggestion] = useState<{
    text: string;
    from: number;
    to: number;
    original: string;
    doc: Editor["state"]["doc"];
  }>();
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function request(rewrite: boolean) {
    if (!destination || pending.current) return;
    const {
      doc,
      selection: { from, to, $from, $to },
    } = editor.state;
    const selection = rewrite ? doc.textBetween(from, to, "\n") : "";
    if (rewrite && (!selection.trim() || selection.length > 5000 || !$from.sameParent($to))) {
      setMessage("Select up to 5,000 characters inside one paragraph first.");
      return;
    }
    const ctl = new AbortController();
    pending.current = ctl;
    setWaiting(true);
    setMessage("");
    try {
      const text = await propose({
        data: {
          ...scope,
          destination,
          instruction,
          selection,
          before: rewrite ? doc.textBetween(Math.max(0, from - 1200), from, "\n") : "",
          after: rewrite ? doc.textBetween(to, Math.min(doc.content.size, to + 1200), "\n") : "",
        },
        signal: ctl.signal,
      });
      if (!ctl.signal.aborted) setSuggestion({ doc, text, from, to, original: selection });
    } catch {
      if (!ctl.signal.aborted)
        setMessage(
          "No suggestion available. Check access, provider and request limits. Your text is unchanged.",
        );
    } finally {
      pending.current = null;
      setWaiting(false);
    }
  }
  function apply() {
    if (!suggestion) return;
    const { doc, text, from, to, original } = suggestion;
    if (editor.state.doc !== doc) {
      setMessage("The draft changed. Request a fresh suggestion.");
      setSuggestion(undefined);
      return;
    }
    if (original) {
      editor.view.dispatch(editor.state.tr.insertText(text.replace(/[\r\n]+/g, " "), from, to));
    } else {
      const content = text.split(/\r?\n/).map((t) => ({
        type: "paragraph",
        ...(t ? { content: [{ type: "text", text: t }] } : {}),
      }));
      editor.commands.setContent(draftBody.parse({ type: "doc", content }) as JSONContent);
    }
    setSuggestion(undefined);
    setInstruction("");
  }
  return (
    <aside className="min-w-0 rounded-xl bg-card border p-4 space-y-3">
      <h3 className="font-semibold">Drafting assistant</h3>
      {!destination ? (
        <p className="text-sm">
          AI is not configured for this firm. You can still edit and save drafts.
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground break-words">
            {destination} receives your instructions. Rewrite also sends your selection and up to
            1,200 characters on each side. No matter files are attached.
          </p>
          {!suggestion ? (
            <>
              <textarea
                className="field w-full"
                aria-label="Drafting instructions"
                rows={5}
                maxLength={1800}
                value={instruction}
                disabled={waiting}
                placeholder="Describe the document or how to change the selected text…"
                onChange={(e) => setInstruction(e.target.value)}
              />
              <Button
                className="w-full"
                disabled={waiting || !instruction.trim()}
                onClick={() => request(false)}
              >
                Generate draft
              </Button>
              <Button
                className="w-full"
                variant="outline"
                disabled={waiting || !instruction.trim()}
                onClick={() => request(true)}
              >
                Rewrite selection
              </Button>
              {waiting && (
                <Button variant="ghost" onClick={() => pending.current?.abort()}>
                  Cancel request
                </Button>
              )}
            </>
          ) : (
            <>
              <p className="text-sm font-medium">
                Unverified proposal · Check facts, law and wording before use.
              </p>
              {suggestion.original && (
                <details>
                  <summary>Original selection</summary>
                  <p className="break-words">{suggestion.original}</p>
                </details>
              )}
              <div className="max-h-96 overflow-auto whitespace-pre-wrap break-words text-sm">
                {suggestion.text}
              </div>
              <Button className="w-full" onClick={apply}>
                {suggestion.original ? "Replace selection" : "Replace entire draft"}
              </Button>
              <Button className="w-full" variant="outline" onClick={() => setSuggestion(undefined)}>
                Discard suggestion
              </Button>
            </>
          )}
          {message && <p role="alert">{message}</p>}
        </>
      )}
    </aside>
  );
}
