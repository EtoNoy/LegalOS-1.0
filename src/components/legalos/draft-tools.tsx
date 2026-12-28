import { PageTools } from "./draft-pages";
import { Extension, type Editor } from "@tiptap/core";
import { useState } from "react";
import {
  FileDown,
  Printer,
  Search,
  PanelRight,
  Focus,
  BookOpen,
  SpellCheck,
  Calendar,
  Signature,
} from "lucide-react";
export const ParagraphLayout = Extension.create({
  name: "paragraphLayout",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          spacing: {
            default: null,
            parseHTML: () => null,
            renderHTML: (a) => (a["spacing"] ? { style: "line-height:" + a["spacing"] } : {}),
          },
          inset: {
            default: null,
            parseHTML: () => null,
            renderHTML: (a) =>
              a["inset"] ? { style: "margin-left:" + a["inset"] * 0.5 + "in" } : {},
          },
        },
      },
    ];
  },
});
export function DraftTools({
  section,
  editor,
  download,
  show,
  focus,
  zoom,
  showRuler,
  ruler,
}: {
  section: string;
  editor: Editor;
  download: () => void;
  show: (name: string) => void;
  focus: () => void;
  zoom: (n: number) => void;
  showRuler: () => void;
  ruler: boolean;
}) {
  const [query, setQuery] = useState("");
  const [replace, setReplace] = useState("");
  const [feedback, setFeedback] = useState("");
  function find() {
    if (!query) return;
    const { doc, selection } = editor.state;
    const matches: number[] = [];
    doc.descendants((n, p) => {
      if (n.isText && n.text) {
        let i = n.text.indexOf(query);
        while (i !== -1) {
          matches.push(p + i);
          i = n.text.indexOf(query, i + query.length);
        }
      }
    });
    const at = matches.find((n) => n >= selection.to) ?? matches[0];
    if (at === undefined) {
      setFeedback("No matches");
      return;
    }
    editor
      .chain()
      .focus()
      .setTextSelection({ from: at, to: at + query.length })
      .scrollIntoView()
      .run();
    setFeedback(matches.indexOf(at) + 1 + " of " + matches.length);
  }
  function update(attrs: Record<string, number>) {
    editor
      .chain()
      .focus()
      .updateAttributes("paragraph", attrs)
      .updateAttributes("heading", attrs)
      .run();
  }
  function insert(text: string) {
    editor.chain().focus().insertContent({ type: "text", text }).run();
  }
  return (
    <div className="draft-ribbon extra-tools">
      <PageTools editor={editor} section={section} />
      {section === "File" && (
        <>
          <button onClick={download}>
            <FileDown />
            Download Word document
          </button>
          <button onClick={() => window.print()}>
            <Printer />
            Print / Save PDF
          </button>
          <small>Open All drafts to import another Word file.</small>
        </>
      )}
      {section === "Insert" && (
        <>
          <button
            onClick={() =>
              insert(
                new Date().toLocaleDateString("en-AU", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                }),
              )
            }
          >
            <Calendar />
            Date
          </button>
          <button onClick={() => insert("____________________________")}>
            <Signature />
            Signature line
          </button>
          {["§", "¶", "©", "™", "—", "–", "…", "•", "✓"].map((s) => (
            <button key={s} title={"Insert " + s} onClick={() => insert(s)}>
              {s}
            </button>
          ))}
        </>
      )}
      {section === "Layout" && (
        <>
          <span>Line spacing</span>
          {[1, 1.15, 1.5, 2].map((n) => (
            <button key={n} onClick={() => update({ spacing: n })}>
              {n}
            </button>
          ))}
          <span>Left indent</span>
          {[0, 1, 2, 3].map((n) => (
            <button key={n} onClick={() => update({ inset: n })}>
              {n * 0.5}″
            </button>
          ))}
        </>
      )}
      {section === "Review" && (
        <>
          <button onClick={() => show("Checks")}>Draft checks</button>
          <button onClick={() => show("Sources")}>
            <BookOpen />
            Matter evidence
          </button>
          <button onClick={() => show("Assistant")}>
            <SpellCheck />
            Drafting assistant
          </button>
          <input
            className="field"
            placeholder="Find text"
            aria-label="Find text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setFeedback("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") find();
            }}
          />
          <button disabled={!query} onClick={find}>
            <Search />
            Find next
          </button>
          <input
            className="field"
            aria-label="Replace with"
            placeholder="Replace with"
            value={replace}
            onChange={(e) => setReplace(e.target.value)}
          />
          <button
            disabled={!query}
            onClick={() => {
              const {
                selection: { from, to },
                doc,
              } = editor.state;
              if (doc.textBetween(from, to) !== query) {
                setFeedback("Find a match first");
                return;
              }
              editor.view.dispatch(editor.state.tr.insertText(replace, from, to));
              setFeedback("Replaced");
            }}
          >
            Replace
          </button>
          <span aria-live="polite">{feedback}</span>
        </>
      )}
      {section === "View" && (
        <>
          <button onClick={() => show("Outline")}>
            <PanelRight />
            Navigation pane
          </button>
          <button onClick={focus}>
            <Focus />
            Focus
          </button>
          <button aria-pressed={ruler} onClick={showRuler}>
            Ruler
          </button>
          {[75, 100, 125, 150].map((n) => (
            <button key={n} onClick={() => zoom(n)}>
              {n}%
            </button>
          ))}
        </>
      )}
    </div>
  );
}
