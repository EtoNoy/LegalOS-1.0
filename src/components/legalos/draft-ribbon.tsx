import { DraftPages } from "./draft-pages";
import { DraftTools } from "./draft-tools";
import { DraftCheck } from "./draft-review";
import { keyOf, mergeSources, type SourceRef } from "@/lib/legalos/draft-review";
import { ListChecks, Highlighter, Subscript, Superscript } from "lucide-react";
import { reviewed, type Picked } from "@/lib/legalos/draft-evidence";
import { useEffect, useState, type ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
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
import { fonts, sizes } from "@/lib/legalos/drafts";
import { useServerFn } from "@tanstack/react-start";
import { loadGraph } from "@/lib/legalos/ai/search.functions";
import type { GraphPage } from "@/lib/legalos/ai/graph";

type Scope = { firmId: string; matterId: string };
export function DraftCanvas({
  editor,
  title,
  scope,
  ai,
  picks,
  onPicks,
  children,
}: {
  editor: Editor;
  title: string;
  scope: Scope;
  ai: boolean;
  picks: Picked[];
  onPicks: (v: Picked[]) => void;
  children: ReactNode;
}) {
  const [section, setSection] = useState("Home");
  const [ruler, setRuler] = useState(true);
  const [panel, setPanel] = useState(
    () => typeof window === "undefined" || window.innerWidth > 930,
  );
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
        font: style["fontFamily"] ?? "Times New Roman",
        size: style["fontSize"] ?? "12pt",
        level: e.getAttributes("heading")["level"] ?? 0,
        align,
        doc: e.state.doc,
      };
    },
  });
  const outline: { label: string; pos: number }[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name === "heading") outline.push({ label: node.textContent, pos: pos + 1 });
  });
  const words = state.doc.textBetween(0, state.doc.content.size, " ").match(/\S+/g)?.length ?? 0;
  async function download() {
    setError("");
    setExporting(true);
    try {
      const { exportWord } = await import("@/lib/legalos/word-export");
      await exportWord(editor.getJSON(), title);
    } catch {
      setError("Word export failed. Check document formatting and retry.");
    } finally {
      setExporting(false);
    }
  }
  return (
    <div className="draft-frame" data-focus={focus} data-compact={compact}>
      <nav aria-label="Ribbon" className="word-tabs">
        <button
          title="Toggle side panel"
          aria-label="Toggle side panel"
          aria-pressed={panel}
          onClick={() => setPanel(!panel)}
        >
          <PanelRight size={16} />
        </button>
        {["File", "Home", "Insert", "Layout", "Review", "View"].map((t) => (
          <button
            aria-pressed={section === t}
            key={t}
            onClick={() => {
              setSection(t);
              if (t === "Layout") setFlow(false);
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
      {section !== "Home" ? (
        <DraftTools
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
                    .setHeading({ level: level === 1 ? 1 : 2 })
                    .run();
                else editor.chain().focus().setParagraph().run();
              }}
            >
              <option value={0}>Normal</option>
              <option value={1}>Heading 1</option>
              <option value={2}>Heading 2</option>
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
            <select
              aria-label="Font size"
              value={state.size}
              onChange={(e) => editor.chain().focus().setFontSize(e.target.value).run()}
            >
              {sizes.map((f) => (
                <option key={f} value={f}>
                  {f.slice(0, -2)}
                </option>
              ))}
            </select>
          </div>
          <div data-group="Font">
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
          <div data-group="Output">
            <button
              title="Print or save PDF"
              aria-label="Print or save PDF"
              onClick={() => window.print()}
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
              ] as const
            ).map(([name, Icon]) => (
              <button key={name} aria-pressed={name === tab} onClick={() => setTab(name)}>
                <Icon size={16} />
                {name}
              </button>
            ))}
          </nav>
          <div hidden={tab !== "Assistant"}>{children}</div>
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
                outline.map((h) => (
                  <button
                    key={h.pos}
                    onClick={() =>
                      editor.chain().focus().setTextSelection(h.pos).scrollIntoView().run()
                    }
                  >
                    {h.label || "Untitled section"}
                  </button>
                ))
              ) : (
                <p>Apply Heading 1 or Heading 2 to a paragraph to navigate your document here.</p>
              )}
              <hr />
              <h4>Editing shortcuts</h4>
              <p>
                Bold · Ctrl / ⌘ B<br />
                Italic · Ctrl / ⌘ I<br />
                Undo · Ctrl / ⌘ Z
              </p>
            </div>
          )}
        </section>
      </div>
      <div className="draft-status">
        <span>
          {words} {words === 1 ? "word" : "words"}
        </span>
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
          A4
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
