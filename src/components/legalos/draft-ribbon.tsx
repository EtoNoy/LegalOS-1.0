import { DraftInspector } from "./draft-inspector";
import { FieldPanel } from "./field-panel";
import { RevisionPanel } from "./revision-panel";
import { confirmReviewOutput, reviewOf, setReview } from "./revision-engine";
import { DraftIndex } from "./draft-index";
import { EditingTools, WordCount, ListOptions } from "./draft-editing";
import { DraftPages } from "./draft-pages";
import { DraftTools } from "./draft-tools";
import { DraftCheck } from "./draft-review";
import { keyOf, mergeSources, type SourceRef } from "@/lib/legalos/draft-review";
import { ListChecks, Highlighter, Subscript, Superscript } from "lucide-react";
import { reviewed, type Picked } from "@/lib/legalos/draft-evidence";
import { useMemo, useRef, useEffect, useState, type ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  ChevronLeft,
  ChevronRight,
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  RemoveFormatting,
  Printer,
  Download,
  PanelRight,
  Minus,
  Plus,
  BookOpen,
  PanelsTopLeft,
  Sparkles,
  FileSearch,
} from "lucide-react";
import { paperName } from "@/lib/legalos/paper";
import { fonts, sizes } from "@/lib/legalos/drafts";
import { useServerFn } from "@tanstack/react-start";
import { loadGraph } from "@/lib/legalos/ai/search.functions";
import type { GraphPage } from "@/lib/legalos/ai/graph";

type Scope = { firmId: string; matterId: string };
export function DraftCanvas({
  editor,
  title,
  duplicate,
  scope,
  ai,
  picks,
  onPicks,
  children,
}: {
  editor: Editor;
  title: string;
  duplicate: ((name: string, clean: boolean) => void) | undefined;
  scope: Scope;
  ai: boolean;
  picks: Picked[];
  onPicks: (v: Picked[]) => void;
  children: ReactNode;
}) {
  const [section, setSection] = useState("Home");
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (editor.isFocused && (e.ctrlKey || e.metaKey)) {
        const key = e.key.toLowerCase();
        const tab =
          e.altKey && !e.shiftKey
            ? ({ m: "Comments", f: "Footnotes", d: "Endnotes" } as Record<string, string>)[key]
            : e.shiftKey && !e.altKey && key === "e"
              ? "Changes"
              : null;
        if (tab) {
          e.preventDefault();
          setCompact(false);
          setFocus(false);
          setPanel(true);
          setTab(tab);
          setSection(tab === "Changes" || tab === "Comments" ? "Review" : "References");
          if (tab === "Changes") {
            const r = reviewOf(editor.state.doc);
            if (!r.tracking || !r.changes.length)
              setReview(editor, { ...r, tracking: !r.tracking });
          } else
            requestAnimationFrame(() => {
              if (!editor.isDestroyed)
                editor.view.dom
                  .closest(".draft-frame")
                  ?.querySelector<HTMLTextAreaElement>(".review-panel textarea")
                  ?.focus();
            });
          return;
        }
      }
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.shiftKey ||
        !["f", "h"].includes(e.key.toLowerCase())
      )
        return;
      if (!editor.isFocused) return;
      e.preventDefault();
      setCompact(false);
      setFocus(false);
      setSection("Review");
      requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        const label = e.key.toLowerCase() === "h" ? "Replace with" : "Find text";
        const field = editor.view.dom
          .closest(".draft-frame")
          ?.querySelector<HTMLInputElement>('input[aria-label="' + label + '"]');
        field?.focus();
        field?.select();
      });
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [editor]);
  const [ruler, setRuler] = useState(true);
  const [panel, setPanel] = useState(
    () => typeof window === "undefined" || window.innerWidth > 930,
  );
  const [markup, setMarkup] = useState(true);
  const [flow, setFlow] = useState(true);
  const [compact, setCompact] = useState(false);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) return;
    const exit = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setFocus(false);
    };
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [focus]);
  const [tab, setTab] = useState(ai ? "Assistant" : "Outline");
  const [fit, setFit] = useState(false);
  const [zoom, changeZoom] = useState(100);
  const setZoom = (value: number) => {
    setFit(false);
    changeZoom(value);
  };
  const [exporting, setExporting] = useState(false);
  const [customSize, setCustomSize] = useState(false);
  const [error, setError] = useState("");
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const active = [
        "bold",
        "italic",
        "underline",
        "strike",
        "highlight",
        "superscript",
        "subscript",
        "bulletList",
        "orderedList",
      ].filter((k) => e.isActive(k));
      const style = e.getAttributes("textStyle");
      const align =
        e.getAttributes("paragraph")["textAlign"] ??
        e.getAttributes("heading")["textAlign"] ??
        "left";
      return {
        active,
        tracking: style["tracking"] ?? 0,
        font: style["fontFamily"] ?? "Times New Roman",
        size: style["fontSize"] ?? "12pt",
        level: e.getAttributes("heading")["level"] ?? 0,
        align,
        doc: e.state.doc,
      };
    },
  });
  const [headingQuery, setHeadingQuery] = useState("");
  const [headingDepth, setHeadingDepth] = useState(6);
  const { outline, words } = useMemo(() => {
    const outline: { label: string; pos: number; level: number }[] = [];
    state.doc.descendants((node, pos) => {
      if (node.type.name === "heading")
        outline.push({ label: node.textContent, pos: pos + 1, level: node.attrs["level"] });
      return !node.isTextblock;
    });
    return {
      outline,
      words: state.doc.textBetween(0, state.doc.content.size, " ", " ").match(/\S+/g)?.length ?? 0,
    };
  }, [state.doc]);
  const filtered = outline.filter(
    (h) =>
      h.level <= headingDepth && h.label.toLowerCase().includes(headingQuery.toLowerCase().trim()),
  );
  const tools = useRef<HTMLDivElement>(null);
  function pan(direction: number) {
    const element = tools.current?.querySelector(".draft-ribbon");
    if (element) element.scrollBy({ left: direction * element.clientWidth * 0.8 });
  }
  async function download() {
    if (exporting || !confirmReviewOutput(editor.state.doc, "Download Word document")) return;
    const snapshot = editor.getJSON();
    const filename = title;
    setError("");
    setExporting(true);
    try {
      const { exportWord } = await import("@/lib/legalos/word-export");
      await exportWord(snapshot, filename);
    } catch {
      setError("Word export failed. Check document formatting and retry.");
    } finally {
      setExporting(false);
    }
  }
  return (
    <div className="draft-frame" data-markup={markup} data-focus={focus} data-compact={compact}>
      <nav aria-label="Ribbon" className="word-tabs">
        <button
          title="Toggle side panel"
          aria-label="Toggle side panel"
          aria-pressed={panel}
          onClick={() => setPanel(!panel)}
        >
          <PanelRight size={16} />
        </button>
        {["File", "Home", "Insert", "Layout", "References", "Review", "View"].map((t) => (
          <button
            aria-pressed={section === t}
            key={t}
            onClick={() => {
              setSection(t);
              if (t === "Layout") setFlow(false);
              if (t === "References") {
                setPanel(true);
                setTab("Index");
              }
              setCompact(false);
            }}
          >
            {t}
          </button>
        ))}
        <button
          className="fold-tools"
          aria-expanded={!compact}
          onClick={() => setCompact(!compact)}
        >
          {compact ? "Show ribbon" : "Hide ribbon"}
        </button>
        <button
          className="word-ai"
          onClick={() => {
            setTab("Assistant");
            setPanel(true);
          }}
        >
          ✦ LegalOS AI
        </button>
      </nav>
      <div className="draft-toolstrip" ref={tools} key={section}>
        <button aria-label="Earlier tools" title="Scroll ribbon left" onClick={() => pan(-1)}>
          <ChevronLeft size={16} />
        </button>
        {section !== "Home" ? (
          <DraftTools
            markup={markup}
            toggleMarkup={() => setMarkup(!markup)}
            duplicate={duplicate}
            title={title}
            section={section}
            editor={editor}
            download={download}
            show={(name) => {
              setPanel(true);
              setTab(name);
            }}
            focus={() => setFocus(true)}
            zoom={setZoom}
            ruler={!flow && ruler}
            showRuler={() => {
              setRuler(flow || !ruler);
              setFlow(false);
            }}
          />
        ) : (
          <div className="draft-ribbon" aria-label="Document formatting" role="group">
            <div data-group="History">
              <button
                title="Undo"
                aria-label="Undo"
                onClick={() => editor.chain().focus().undo().run()}
              >
                <Undo2 />
              </button>
              <button
                title="Redo"
                aria-label="Redo"
                onClick={() => editor.chain().focus().redo().run()}
              >
                <Redo2 />
              </button>
            </div>
            <div data-group="Styles & type">
              <select
                aria-label="Paragraph style"
                value={state["level"]}
                onChange={(e) => {
                  const level = Number(e.target.value);
                  if (level)
                    editor
                      .chain()
                      .focus()
                      .setHeading({ level: level as 1 | 2 | 3 | 4 | 5 | 6 })
                      .run();
                  else editor.chain().focus().setParagraph().run();
                }}
              >
                <option value={0}>Normal</option>
                <option value={1}>Heading 1</option>
                {[2, 3, 4, 5, 6].map((n) => (
                  <option value={n} key={n}>
                    Heading {n}
                  </option>
                ))}
              </select>
              <select
                aria-label="Font family"
                value={state.font}
                onChange={(e) => editor.chain().focus().setFontFamily(e.target.value).run()}
              >
                {fonts.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
              {customSize ? (
                <form
                  className="draft-precise"
                  onSubmit={(e) => {
                    e.preventDefault();
                    editor
                      .chain()
                      .focus()
                      .setFontSize(Number(new FormData(e.currentTarget).get("size")) + "pt")
                      .run();
                    setCustomSize(false);
                  }}
                >
                  <input
                    type="number"
                    min={6}
                    max={144}
                    step={0.5}
                    name="size"
                    aria-label="Custom size in points"
                    required
                    defaultValue={parseFloat(state.size)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setCustomSize(false);
                    }}
                  />
                  <button type="submit">Apply</button>
                  <button type="button" onClick={() => setCustomSize(false)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <select
                  aria-label="Font size"
                  value={state.size}
                  onChange={(e) => {
                    if (e.target.value === "custom") {
                      setCustomSize(true);
                      return;
                    }
                    editor.chain().focus().setFontSize(e.target.value).run();
                  }}
                >
                  {Array.from(new Set([...sizes, state.size])).map((f) => (
                    <option key={f} value={f}>
                      {f.slice(0, -2)}
                    </option>
                  ))}
                  <option value="custom">Custom…</option>
                </select>
              )}
            </div>
            <EditingTools editor={editor} />
            <div data-group="Font">
              <label title="Character spacing in points">
                AV↔{" "}
                <select
                  aria-label="Character spacing"
                  value={state.tracking}
                  onChange={(e) =>
                    editor
                      .chain()
                      .focus()
                      .setMark("textStyle", { tracking: Number(e.target.value) || null })
                      .removeEmptyTextStyle()
                      .run()
                  }
                >
                  {Array.from(
                    new Set([-20, -10, 0, 5, 10, 20, 30, 40, 60, 80, 100, 200, state.tracking]),
                  ).map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? "Normal" : (n > 0 ? "+" : "") + n / 20 + " pt"}
                    </option>
                  ))}
                </select>
              </label>
              {(
                [
                  ["bold", Bold],
                  ["italic", Italic],
                  ["underline", Underline],
                  ["strike", Strikethrough],
                  ["subscript", Subscript],
                  ["superscript", Superscript],
                  ["highlight", Highlighter],
                ] as const
              ).map(([mark, Icon]) => (
                <button
                  key={mark}
                  title={mark}
                  aria-label={mark}
                  aria-pressed={state.active.includes(mark)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => editor.chain().focus().toggleMark(mark).run()}
                >
                  <Icon />
                </button>
              ))}
              <label className="ink-picker" title="Font colour">
                A
                <input
                  aria-label="Font colour"
                  type="color"
                  defaultValue="#164e46"
                  onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
                />
              </label>
              <button
                title="Clear formatting"
                aria-label="Clear formatting"
                onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
              >
                <RemoveFormatting />
              </button>
            </div>
            <div data-group="Alignment">
              {(
                [
                  ["left", AlignLeft],
                  ["center", AlignCenter],
                  ["right", AlignRight],
                  ["justify", AlignJustify],
                ] as const
              ).map(([align, Icon]) => (
                <button
                  key={align}
                  title={"Align " + align}
                  aria-label={"Align " + align}
                  aria-pressed={state.align === align}
                  onClick={() => editor.chain().focus().setTextAlign(align).run()}
                >
                  <Icon />
                </button>
              ))}
            </div>
            <div data-group="Lists">
              <button
                title="Bullet list"
                aria-label="Bullet list"
                aria-pressed={state.active.includes("bulletList")}
                onClick={() => editor.chain().focus().toggleBulletList().run()}
              >
                <List />
              </button>
              <button
                title="Numbered list"
                aria-label="Numbered list"
                aria-pressed={state.active.includes("orderedList")}
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
              >
                <ListOrdered />
              </button>
            </div>
            <ListOptions editor={editor} />
            <div data-group="Output">
              <button
                title="Print or save PDF"
                aria-label="Print or save PDF"
                onClick={() => {
                  if (confirmReviewOutput(editor.state.doc, "Print or save PDF")) window.print();
                }}
              >
                <Printer />
              </button>
              <button disabled={exporting} onClick={download}>
                <Download />
                Word
              </button>
            </div>
          </div>
        )}
        <button aria-label="More tools" title="Scroll ribbon right" onClick={() => pan(1)}>
          <ChevronRight size={16} />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className={"draft-split" + (panel ? "" : " wide")}>
        <div className="page-work">
          <DraftPages
            fit={fit}
            setFit={setFit}
            editor={editor}
            zoom={zoom}
            ruler={ruler}
            flow={flow}
          />
        </div>
        <section className="draft-panel" hidden={!panel}>
          <nav aria-label="Drafting tools">
            {(
              [
                ["Outline", PanelsTopLeft],
                ["Sources", FileSearch],
                ["Assistant", Sparkles],
                ["Checks", ListChecks],
                ["Changes", ListChecks],
                ["Comments", FileSearch],
              ] as const
            ).map(([name, Icon]) => (
              <button key={name} aria-pressed={name === tab} onClick={() => setTab(name)}>
                <Icon size={16} />
                {name}
              </button>
            ))}
          </nav>
          {["Contents", "Footnotes", "Endnotes", "Bookmarks", "Cross-references"].includes(tab) && (
            <FieldPanel key={tab} tab={tab} editor={editor} />
          )}
          {(tab === "Changes" || tab === "Comments") && (
            <RevisionPanel key={tab} editor={editor} comments={tab === "Comments"} />
          )}
          {tab === "Inspect" && <DraftInspector editor={editor} show={setTab} />}
          <div hidden={tab !== "Assistant"}>{children}</div>
          {(tab === "Index" || tab === "Accessibility") && (
            <DraftIndex editor={editor} access={tab === "Accessibility"} />
          )}
          {tab === "Checks" && (
            <DraftCheck
              editor={editor}
              scope={scope}
              onSelectFact={
                ai && picks.length < 5
                  ? (fact) => {
                      onPicks([...picks.filter((p) => p.ref.id !== fact.ref.id), fact]);
                      setTab("Assistant");
                    }
                  : undefined
              }
            />
          )}
          {tab === "Sources" && (
            <Sources editor={editor} scope={scope} picks={picks} onPicks={onPicks} ai={ai} />
          )}
          {tab === "Outline" && (
            <div className="draft-outline">
              <BookOpen size={22} />
              <h4>Document outline</h4>
              {outline.length ? (
                <>
                  <input
                    className="field"
                    type="search"
                    placeholder="Search headings"
                    aria-label="Search headings"
                    value={headingQuery}
                    onChange={(e) => setHeadingQuery(e.target.value)}
                  />
                  <select
                    className="field"
                    aria-label="Outline depth"
                    value={headingDepth}
                    onChange={(e) => setHeadingDepth(Number(e.target.value))}
                  >
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        {n === 6 ? "All levels" : n === 1 ? "Main headings" : "Levels 1–" + n}
                      </option>
                    ))}
                  </select>
                  {!filtered.length && <p>No matching headings</p>}
                  {filtered.map((h) => (
                    <button
                      key={h.pos}
                      style={{
                        paddingInlineStart: 8 + (h.level - 1) * 10,
                        fontWeight: h.level === 1 ? 600 : 400,
                      }}
                      onClick={() =>
                        editor.chain().focus().setTextSelection(h.pos).scrollIntoView().run()
                      }
                    >
                      {h.label || "Untitled section"}
                    </button>
                  ))}
                </>
              ) : (
                <p>Apply a heading style to a paragraph to navigate your document here.</p>
              )}
              <hr />
              <h4>Editing shortcuts</h4>
              <p>
                Bold · Ctrl / ⌘ B<br />
                Italic · Ctrl / ⌘ I<br />
                Undo · Ctrl / ⌘ Z<br />
                Find · Ctrl / ⌘ F<br />
                Replace · Ctrl / ⌘ H<br />
                Page break · Ctrl / ⌘ Enter
                <br />
                Comment · Ctrl / ⌘ Alt M<br />
                Track Changes · Ctrl / ⌘ Shift E<br />
                Footnote · Ctrl / ⌘ Alt F<br />
                Endnote · Ctrl / ⌘ Alt D
              </p>
            </div>
          )}
        </section>
      </div>
      <div className="draft-status">
        {reviewOf(state.doc).tracking && (
          <button
            className="tracking-on"
            onClick={() => {
              setPanel(true);
              setTab("Changes");
              setFocus(false);
            }}
          >
            Tracking · {reviewOf(state.doc).changes.length}
          </button>
        )}
        <WordCount editor={editor} words={words} />
        <button
          aria-pressed={flow}
          title="Scroll continuously without page gaps"
          onClick={() => setFlow(true)}
        >
          Continuous
        </button>
        <button
          aria-pressed={!flow}
          title="See paper margins, headers and footers"
          onClick={() => setFlow(false)}
        >
          {paperName(state.doc.attrs["layout"]?.paper)}
        </button>
        <button
          aria-pressed={focus}
          title="Hide workspace controls. Escape to exit."
          onClick={() => setFocus(!focus)}
        >
          {focus ? "Exit focus" : "Focus mode"}
        </button>
        <button
          aria-label="Zoom out"
          disabled={zoom <= 70}
          onClick={() => setZoom(Math.max(70, zoom - 10))}
        >
          <Minus size={15} />
        </button>
        <button title="Reset zoom" onClick={() => setZoom(100)}>
          {fit && !flow ? "Fit" : zoom + "%"}
        </button>
        <button
          aria-label="Zoom in"
          disabled={zoom >= 150}
          onClick={() => setZoom(Math.min(150, zoom + 10))}
        >
          <Plus size={15} />
        </button>
      </div>
    </div>
  );
}

function Sources({
  editor,
  scope,
  picks,
  onPicks,
  ai,
}: {
  scope: Scope;
  picks: Picked[];
  onPicks: (v: Picked[]) => void;
  ai: boolean;
  editor: Editor;
}) {
  const read = useServerFn(loadGraph);
  const [page, setPage] = useState<GraphPage>();
  const [busy, setBusy] = useState(false);
  const linked = useEditorState({
    editor,
    selector: ({ editor: e }) => (e.state.doc.attrs["sources"] ?? []) as SourceRef[],
  });
  const [term, search] = useState("");
  const [only, filter] = useState(false);
  const visible = page?.edges
    .slice(0, 25)
    .filter(
      (e) =>
        (!only || reviewed(e, offset)) &&
        [e.name, e.claim.quote, e.decisions[0]?.correction]
          .join(" ")
          .toLowerCase()
          .includes(term.trim().toLowerCase()),
    );
  const [failed, setFailed] = useState(false);
  const [offset, setOffset] = useState(0);
  async function load(next: number) {
    setBusy(true);
    setFailed(false);
    setPage(undefined);
    try {
      setPage(await read({ data: { ...scope, history: false, offset: next, filter: "" } }));
      setOffset(next);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="draft-outline">
      <h4>Matter evidence</h4>
      <p>
        Link reviewed facts to this draft for future checks. Linking alone never sends them to AI.
        {ai && " Select up to five separately for the assistant."}
      </p>
      <button disabled={busy} onClick={() => load(0)}>
        {busy ? "Loading…" : page ? "Refresh sources" : "Load sources"}
      </button>
      {failed && <p role="alert">Sources unavailable. Check access and indexing.</p>}
      {page && !page.edges.length && <p>No indexed claims found.</p>}
      {page && (
        <>
          <input
            className="field w-full"
            type="search"
            aria-label="Filter this source page"
            placeholder="Filter this page…"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
          <label>
            <input type="checkbox" checked={only} onChange={(e) => filter(e.target.checked)} />{" "}
            Reviewed facts only
          </label>
          {page.edges.length > 0 && !visible?.length && <p>No matches on this page.</p>}
        </>
      )}
      {visible?.map((e) => {
        const pick = reviewed(e, offset);
        const attached = pick && linked.some((r) => keyOf(r) === keyOf(pick.ref));
        return (
          <article key={e.id}>
            {pick && (
              <button
                disabled={!!attached || linked.length >= 25}
                onClick={() =>
                  editor.view.dispatch(
                    editor.state.tr.setDocAttribute("sources", mergeSources(linked, [pick.ref])),
                  )
                }
              >
                {attached
                  ? "Linked to draft"
                  : linked.length >= 25
                    ? "25 links reached"
                    : "Link to draft"}
              </button>
            )}
            {ai && pick && (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={picks.some((x) => x.ref.id === e.id)}
                  disabled={picks.length >= 5 && !picks.some((x) => x.ref.id === e.id)}
                  onChange={(event) =>
                    onPicks(
                      event.target.checked
                        ? [...picks, reviewed(e, offset)!]
                        : picks.filter((x) => x.ref.id !== e.id),
                    )
                  }
                />
                Use in assistant
              </label>
            )}
            <strong>{e.decisions[0]?.verdict ?? "Unverified"}</strong>
            <p>{e.claim.quote}</p>
            {e.decisions[0]?.correction && <p>Correction · {e.decisions[0].correction}</p>}
            <small>
              {e.name} · v{e.version_number} · {e.page ? "Page " + e.page : "Excerpt " + e.ordinal}
            </small>
          </article>
        );
      })}
      {offset > 0 && (
        <button disabled={busy} onClick={() => load(offset - 25)}>
          Previous
        </button>
      )}
      {page && page.edges.length > 25 && <button onClick={() => load(offset + 25)}>Next</button>}
    </div>
  );
}
