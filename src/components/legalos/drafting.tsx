import { RevisionEngine } from "./revision-engine";
import { TextChanges } from "./text-changes";
import { mergeSources, quoteRange } from "@/lib/legalos/draft-review";
import { pageExtensions } from "./page-layout";
import { ParagraphLayout } from "./draft-tools";
import { Color } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import Superscript from "@tiptap/extension-superscript";
import Subscript from "@tiptap/extension-subscript";
import { ImportWord } from "./import-word";
import { resolveFacts, type Picked } from "@/lib/legalos/draft-evidence";
import { loadGraph } from "@/lib/legalos/ai/search.functions";
import { TextStyle, FontFamily, FontSize } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import { BriefcaseBusiness, ChevronRight, Search, FileText } from "lucide-react";
import { DraftCanvas } from "./draft-ribbon";
import { StartBanner, Starters } from "./draft-starters";
import { starters, startDocument } from "@/lib/legalos/draft-templates";
import { useEffect, useRef, useState } from "react";
import { Link, useBlocker } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEditor, type Editor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Button } from "@/components/ui/button";
import { useFirm } from "./firm-context";
import { getFirmMatterDirectory } from "@/lib/legalos/firm.functions";
import { proposeDraft, readWorkingDraft, saveWorkingDraft } from "@/lib/legalos/drafts.functions";
import { validateReview, draftBody, type DraftBody, type Head } from "@/lib/legalos/drafts";
import "./drafting.css";

type Scope = { firmId: string; matterId: string };
export function Drafting({
  matter,
  start,
}: {
  matter: string | undefined;
  start: number | undefined;
}) {
  const { firm, role, userId } = useFirm();
  if (!firm || !(role === "owner" || role === "solicitor"))
    return <p>Choose a firm with owner or solicitor access to draft documents.</p>;
  return (
    <div key={[userId, firm.id, matter, start].join("-")} className="draft-home">
      {matter && (
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Drafting</h2>
            <p className="text-sm text-muted-foreground">
              Create a document or pick up where you left off.
            </p>
          </div>
          {matter && (
            <Link to="/drafting" search={{}} className="text-link">
              Change matter
            </Link>
          )}
        </header>
      )}
      {matter ? (
        <Library firmId={firm.id} matterId={matter} start={start} />
      ) : (
        <Picker firmId={firm.id} />
      )}
    </div>
  );
}
function Picker({ firmId }: { firmId: string }) {
  const [selected, select] = useState<number>();
  const list = useServerFn(getFirmMatterDirectory);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState<Awaited<ReturnType<typeof list>>>();
  const [retry, setRetry] = useState(0);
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
  }, [firmId, offset, search, list, retry]);
  function pick(index: number | undefined) {
    select(index);
    const input = document.getElementById("draft-find");
    input?.focus({ preventScroll: true });
    input?.closest(".draft-picker")?.scrollIntoView?.({ block: "start" });
  }
  return (
    <section>
      <StartBanner choose={() => pick(0)} browse={() => pick(undefined)} />
      <Starters selected={selected} choose={pick} />
      <div className="draft-picker">
        <div className="draft-find">
          <h3>
            {selected === undefined
              ? "Find drafts by matter"
              : "Choose a matter for " + starters[selected]?.[0]}
          </h3>
          {selected !== undefined && <button onClick={() => select(undefined)}>Cancel</button>}
          <label>
            <Search size={16} />
            <input
              id="draft-find"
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
          </label>
        </div>
        <div className="draft-rows" aria-live="polite">
          {error ? (
            <p role="alert">
              Unable to load matters.{" "}
              <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
                Retry
              </Button>
            </p>
          ) : !page ? (
            "Loading matters…"
          ) : !page.matters.length ? (
            search ? (
              <p>
                No matching matters.{" "}
                <Button
                  variant="outline"
                  onClick={() => {
                    setOffset(0);
                    setSearch("");
                  }}
                >
                  Clear search
                </Button>
              </p>
            ) : (
              "No matters available for drafting."
            )
          ) : (
            page.matters.map((m) => (
              <Link
                key={m.id}
                className="draft-row"
                to="/drafting"
                search={{ matter: m.id, start: selected }}
              >
                <BriefcaseBusiness size={19} />
                <span>
                  <strong>{m.title}</strong>
                  <small>
                    {[m.reference, m.practice_area].filter(Boolean).join(" · ") || "Matter"}
                  </small>
                </span>
                <em>{selected === undefined ? "View drafts" : "Create draft"}</em>
                <ChevronRight size={17} />
              </Link>
            ))
          )}
        </div>
      </div>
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
function Library({ start, ...scope }: Scope & { start: number | undefined }) {
  const read = useServerFn(readWorkingDraft);
  const [query, setQuery] = useState("");
  const [alphabetical, setAlphabetical] = useState(false);
  const [heads, setHeads] = useState<Head[]>([]);
  const [destination, setDestination] = useState<string | null>(null);
  const [current, setCurrent] = useState<Working | undefined>(() =>
    start === undefined ? undefined : startDocument(start),
  );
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
  const matches = heads.filter((h) => h.title.toLowerCase().includes(query.trim().toLowerCase()));
  if (alphabetical)
    matches.sort((a, b) => a.title.localeCompare(b.title, "en-AU", { numeric: true }));
  if (status)
    return (
      <p role="status">
        {status}{" "}
        {status.startsWith("Unable") || status.startsWith("Draft unavailable") ? (
          <Button variant="outline" onClick={() => setReload((n) => n + 1)}>
            Retry
          </Button>
        ) : null}
      </p>
    );
  return (
    <section className="space-y-3">
      <div className="draft-matter">
        <BriefcaseBusiness size={16} />
        {label}
      </div>
      {current ? (
        <WritingDesk
          key={current.id}
          openCopy={setCurrent}
          scope={scope}
          initial={current}
          destination={destination}
          close={() => {
            setQuery("");
            setCurrent(undefined);
            setReload((n) => n + 1);
          }}
        />
      ) : (
        <div>
          <div className="library-actions">
            <Button onClick={() => setCurrent(startDocument(0))}>Blank document</Button>
            <ImportWord open={setCurrent} />
          </div>
          <Starters choose={(i) => setCurrent(startDocument(i))} />
          <div className="draft-picker">
            <div className="draft-find">
              <h3>Saved drafts ({heads.length})</h3>
              {heads.length > 0 && (
                <>
                  <label>
                    <Search size={16} />
                    <input
                      className="field"
                      type="search"
                      aria-label="Search drafts"
                      placeholder="Search draft titles"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <select
                    className="field"
                    aria-label="Sort drafts"
                    value={alphabetical ? "title" : "recent"}
                    onChange={(e) => setAlphabetical(e.target.value === "title")}
                  >
                    <option value="recent">Last edited</option>
                    <option value="title">Title A–Z</option>
                  </select>
                </>
              )}
            </div>
            {heads.length > 0 && !matches.length && (
              <p>
                No matching drafts.{" "}
                <Button variant="outline" onClick={() => setQuery("")}>
                  Clear search
                </Button>
              </p>
            )}
            {!heads.length && (
              <p>Start a new draft to write from scratch or generate a proposal with AI.</p>
            )}
            {matches.map((h) => (
              <button className="draft-row" key={h.draft} onClick={() => open(h.draft)}>
                <FileText size={18} />
                <strong>{h.title}</strong>
                <span className="text-sm text-muted-foreground">
                  Version {h.revision} · {new Date(h.saved).toLocaleString("en-AU")}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
export function WritingDesk({
  openCopy,
  scope,
  initial,
  destination,
  close,
}: {
  scope: Scope;
  openCopy?: (copy: Working) => void;
  initial: Working;
  destination: string | null;
  close: () => void;
}) {
  const [picks, setPicks] = useState<Picked[]>([]);
  const reviewer = useFirm();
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
      RevisionEngine.configure({
        name: reviewer.profile?.full_name || reviewer.userId?.slice(0, 8) || "Reviewer",
      }),
      ...pageExtensions,
      ParagraphLayout,
      Color,
      Highlight,
      Superscript,
      Subscript,
      TextStyle,
      FontFamily,
      FontSize,
      TextAlign.configure({ types: ["paragraph", "heading"] }),
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        link: false,

        code: false,
        codeBlock: false,
        horizontalRule: false,
        blockquote: false,
        trailingNode: {
          node: "paragraph",
          notAfter: ["paragraph", "heading", "orderedList", "bulletList"],
        },
      }),
    ],
    content: initial.body as JSONContent,
    editorProps: {
      transformPastedHTML: (html) => {
        const d = new DOMParser().parseFromString(html, "text/html");
        d.querySelectorAll("[style]").forEach((el) => el.removeAttribute("style"));
        return d.body.innerHTML;
      },

      attributes: {
        lang: "en-AU",
        spellcheck: "true",
        "aria-label": "Draft content",
        role: "textbox",
        "aria-multiline": "true",
      },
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
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (state !== "conflict" && (dirty || revision === 0)) void persistRef.current();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [dirty, state, revision]);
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
    <div className="draft-desk">
      <div className="draft-title">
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
          <p>
            Compared with the working copy · {history.body.attrs?.sources?.length ?? 0} linked
            sources in this version
          </p>
          <TextChanges
            before={editor.schema
              .nodeFromJSON(history.body)
              .textBetween(0, editor.schema.nodeFromJSON(history.body).content.size, "\n")}
            after={editor.getText({ blockSeparator: "\n" })}
          />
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
                const old = editor.schema.nodeFromJSON(history.body);
                editor.view.dispatch(
                  editor.state.tr
                    .replaceWith(0, editor.state.doc.content.size, old.content)
                    .setMeta("legalReviewDecision", true)
                    .setDocAttribute("review", history.body.attrs?.review ?? null)
                    .setDocAttribute("layout", history.body.attrs?.layout ?? null)
                    .setDocAttribute("sources", history.body.attrs?.sources ?? null),
                );
                setPicks([]);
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
      <DraftCanvas
        duplicate={
          openCopy && state === "ready" && !dirty && revision > 0
            ? (name, clean) =>
                openCopy({
                  id: crypto.randomUUID(),
                  title: name,
                  revision: 0,
                  body: draftBody.parse(
                    clean
                      ? { ...editor.getJSON(), attrs: { ...editor.state.doc.attrs, review: null } }
                      : editor.getJSON(),
                  ),
                })
            : undefined
        }
        picks={picks}
        onPicks={setPicks}
        editor={editor}
        title={title}
        scope={scope}
        ai={!!destination}
      >
        <Assistant
          picks={picks}
          clear={() => setPicks([])}
          editor={editor}
          scope={scope}
          destination={destination}
        />
      </DraftCanvas>
    </div>
  );
}

function Assistant({
  picks,
  clear,
  scope,
  editor,
  destination,
}: {
  picks: Picked[];
  clear: () => void;
  scope: Scope;
  editor: Editor;
  destination: string | null;
}) {
  const read = useServerFn(loadGraph);
  const propose = useServerFn(proposeDraft);
  const [instruction, setInstruction] = useState("");
  const [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [suggestion, setSuggestion] = useState<{
    text: string;
    from: number;
    to: number;
    original: string;
    picks: Picked[];
    doc: Editor["state"]["doc"];
  }>();
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const [inspection, inspect] = useState<{
    picks: Picked[];
    doc: Editor["state"]["doc"];
    text: string;
    start: number;
    end: number;
    findings?: ReturnType<typeof validateReview>;
  }>();
  function previewReview() {
    const {
      doc,
      selection: { from, to, empty },
    } = editor.state;
    const text = empty
      ? doc.textBetween(0, doc.content.size, "\n")
      : doc.textBetween(from, to, "\n");
    if (!text.trim() || text.length > 5000) {
      setMessage("Choose a passage of up to 5,000 characters to review.");
      return;
    }
    setMessage("");
    inspect({ doc, text, picks, start: empty ? 0 : from, end: empty ? doc.content.size : to });
  }
  async function request(rewrite: boolean, review = false) {
    if (!destination || pending.current) return;
    const {
      doc,
      selection: { from, to, $from, $to },
    } = editor.state;
    if (review && inspection?.doc !== doc) {
      inspect(undefined);
      setMessage("The draft changed. Preview the passage again.");
      return;
    }
    const selection = review ? inspection!.text : rewrite ? doc.textBetween(from, to, "\n") : "";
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
          evidence: (review ? inspection!.picks : picks).map((p) => p.ref),
          instruction: review
            ? "Review the passage against the selected evidence and flag specific issues for solicitor review."
            : instruction,
          ...(review ? { review: true as const } : {}),
          selection,
          before: rewrite ? doc.textBetween(Math.max(0, from - 1200), from, "\n") : "",
          after: rewrite ? doc.textBetween(to, Math.min(doc.content.size, to + 1200), "\n") : "",
        },
        signal: ctl.signal,
      });
      if (ctl.signal.aborted) return;
      if (review) {
        if (editor.isDestroyed || editor.state.doc !== doc) {
          inspect(undefined);
          setMessage("Draft changed. Run a new review.");
          return;
        }
        inspect({
          ...inspection!,
          text: selection,
          doc,
          findings: validateReview(JSON.parse(text), selection),
        });
        return;
      }
      setSuggestion({ picks, doc, text, from, to, original: selection });
    } catch {
      if (!ctl.signal.aborted)
        setMessage(
          review
            ? "Review unavailable or excerpts could not be verified. Your draft is unchanged."
            : "No suggestion available. Refresh selected evidence and check access or provider settings. Your text is unchanged.",
        );
    } finally {
      pending.current = null;
      setWaiting(false);
    }
  }
  async function apply(append = false) {
    if (!suggestion) return;
    const { doc, text, from, to, original } = suggestion;
    if (suggestion.picks.length) {
      setWaiting(true);
      try {
        const current = await resolveFacts(
          suggestion.picks.map((p) => p.ref),
          (offset) => read({ data: { ...scope, history: false, filter: "", offset } }),
        );
        if (current.some((v, i) => suggestion.picks[i]?.fact !== v)) throw Error();
      } catch {
        setMessage("Evidence changed or is unavailable. Refresh sources and generate again.");
        setSuggestion(undefined);
        clear();
        return;
      } finally {
        setWaiting(false);
      }
    }
    if (editor.isDestroyed) return;
    if (editor.state.doc !== doc) {
      setMessage("The draft changed. Request a fresh suggestion.");
      setSuggestion(undefined);
      return;
    }
    const tr = editor.state.tr;
    const sources = mergeSources(
      original || append ? (doc.attrs["sources"] ?? []) : [],
      suggestion.picks.map((p) => p.ref),
    );
    if (sources.length > 25) {
      setMessage("Unlink unused sources in Checks to stay within 25 links.");
      return;
    }
    if (original) {
      tr.insertText(text.replace(/[\r\n]+/g, " "), from, to);
    } else {
      const content = text.split(/\r?\n/).map((t) => ({
        type: "paragraph",
        ...(t ? { content: [{ type: "text", text: t }] } : {}),
      }));
      const generated = editor.schema.nodeFromJSON({ type: "doc", content });
      tr.replaceWith(append ? doc.content.size : 0, doc.content.size, generated.content);
    }
    tr.setDocAttribute("sources", sources);
    if (!draftBody.safeParse(tr.doc.toJSON()).success) {
      setMessage("Proposal exceeds the draft limits. Request a shorter version.");
      return;
    }
    editor.view.dispatch(tr);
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
            1,200 characters on each side. Selected facts below are included. No files are sent.
          </p>
          {(inspection?.picks ?? suggestion?.picks ?? picks).map((p) => (
            <div key={p.ref.id} className="rounded border p-2 text-sm">
              {p.fact}
              <small className="block">
                {p.label} · review {p.ref.revision}
              </small>
            </div>
          ))}
          {!suggestion && !inspection && picks.length > 0 && (
            <button disabled={waiting} onClick={clear}>
              Clear selected facts
            </button>
          )}
          {inspection ? (
            <div className="review-result">
              <h4>Solicitor review</h4>
              {inspection.doc !== editor.state.doc && (
                <p role="alert">The draft changed since this snapshot.</p>
              )}
              <details open={!inspection.findings}>
                <summary>Passage · {inspection.text.length} characters</summary>
                <p className="change-body">{inspection.text}</p>
              </details>
              {inspection.findings ? (
                <>
                  <p>
                    AI suggestions for this snapshot only. Confirm against the original documents.
                  </p>
                  {!inspection.findings.length && (
                    <p>No specific concerns returned. This is not clearance.</p>
                  )}
                  {inspection.findings.map((finding, i) => {
                    const range =
                      inspection.doc === editor.state.doc
                        ? quoteRange(
                            inspection.doc,
                            finding.quote,
                            inspection.start,
                            inspection.end,
                          )
                        : undefined;
                    return (
                      <article key={i}>
                        <strong>{finding.kind}</strong>
                        <blockquote>{finding.quote}</blockquote>
                        {range && (
                          <Button
                            variant="outline"
                            onClick={() => {
                              if (inspection.doc === editor.state.doc)
                                editor
                                  .chain()
                                  .focus()
                                  .setTextSelection(range)
                                  .scrollIntoView()
                                  .run();
                            }}
                          >
                            Show in draft
                          </Button>
                        )}
                        <p>{finding.concern}</p>
                        <p>
                          <b>Check</b> · {finding.check}
                        </p>
                      </article>
                    );
                  })}
                </>
              ) : (
                <>
                  <p>
                    Send the passage above and selected facts to {destination} for review? This
                    leaves the draft unchanged.
                  </p>
                  <Button disabled={waiting} onClick={() => request(false, true)}>
                    Run AI review
                  </Button>
                </>
              )}
              <Button
                variant="outline"
                onClick={() => {
                  pending.current?.abort();
                  inspect(undefined);
                }}
              >
                {waiting ? "Cancel review" : "Close review"}
              </Button>
            </div>
          ) : !suggestion ? (
            <>
              <Button
                className="w-full"
                variant="outline"
                disabled={waiting}
                onClick={previewReview}
              >
                Review draft or selection
              </Button>
              <div className="prompt-actions">
                {[
                  [
                    "Client update",
                    "Draft a plain-English client update. Separate confirmed facts, outstanding questions and next steps. Use placeholders for missing details.",
                  ],
                  [
                    "Evidence summary",
                    "Organise the selected facts by issue. Identify disagreements and missing evidence. Do not infer dates, identities or legal authority.",
                  ],
                  [
                    "Chronology",
                    "Draft a chronological account from selected facts. Separate undated events and flag uncertain dates.",
                  ],
                  [
                    "Simplify",
                    "Rewrite in plain English. Preserve every qualification, date, amount and defined term.",
                  ],
                ].map(([label, prompt]) => (
                  <button
                    key={label}
                    disabled={waiting || instruction.length + prompt!.length + 1 > 1800}
                    onClick={() => setInstruction((v) => [v, prompt].filter(Boolean).join("\n"))}
                  >
                    {label}
                  </button>
                ))}
              </div>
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
              <details>
                <summary>Compare wording and figures</summary>
                <TextChanges
                  before={
                    suggestion.original ||
                    suggestion.doc.textBetween(0, suggestion.doc.content.size, "\n")
                  }
                  after={
                    suggestion.original ? suggestion.text.replace(/[\r\n]+/g, " ") : suggestion.text
                  }
                />
              </details>
              {!suggestion.original && (
                <>
                  <Button className="w-full" disabled={waiting} onClick={() => apply(true)}>
                    Append to draft
                  </Button>
                  <p className="text-xs">
                    Replacing removes existing content, including tables, pictures and previous
                    evidence links.
                  </p>
                </>
              )}
              <Button
                className="w-full"
                variant={suggestion.original ? "default" : "outline"}
                disabled={waiting}
                onClick={() => apply()}
              >
                {suggestion.original ? "Replace selection" : "Replace entire draft"}
              </Button>
              <Button
                className="w-full"
                variant="outline"
                disabled={waiting}
                onClick={() => setSuggestion(undefined)}
              >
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
