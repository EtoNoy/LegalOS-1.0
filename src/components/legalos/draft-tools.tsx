import { plainDraft } from "./draft-fields";
import { confirmReviewOutput, reviewOf, setReview } from "./revision-engine";
import { useState } from "react";
import { useEditorState } from "@tiptap/react";
import { PageTools } from "./draft-pages";
import { Extension, type Editor } from "@tiptap/core";
import { DraftFind } from "./draft-find";
import {
  FileDown,
  Printer,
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
          ...Object.fromEntries(
            Object.entries({
              before: "margin-top",
              after: "margin-bottom",
              firstLine: "text-indent",
              rightIndent: "margin-right",
              keepLines: "break-inside",
              keepNext: "break-after",
            }).map(([key, css]) => [
              key,
              {
                default: null,
                parseHTML: () => null,
                renderHTML: (attrs: Record<string, unknown>) => {
                  const val = attrs[key];
                  if (val == null) return {};
                  return {
                    style:
                      css +
                      ":" +
                      (typeof val === "boolean" ? (val ? "avoid" : "auto") : Number(val) + "pt"),
                  };
                },
              },
            ]),
          ),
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
  markup,
  toggleMarkup,
  section,
  editor,
  title,
  duplicate,
  download,
  show,
  focus,
  zoom,
  showRuler,
  ruler,
}: {
  markup: boolean;
  toggleMarkup: () => void;
  section: string;
  editor: Editor;
  title: string;
  duplicate: ((name: string, clean: boolean) => void) | undefined;
  download: () => void;
  show: (name: string) => void;
  focus: () => void;
  zoom: (n: number) => void;
  showRuler: () => void;
  ruler: boolean;
}) {
  const [clean, setClean] = useState(false);
  const [copyName, setCopyName] = useState("");
  const current = useEditorState({
    editor,
    selector: ({ editor: e }) => e.getAttributes(e.isActive("heading") ? "heading" : "paragraph"),
  });
  const review = useEditorState({ editor, selector: ({ editor: e }) => reviewOf(e.state.doc) });
  function update(attrs: Record<string, number | boolean | null>) {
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
          <button onClick={() => show("Inspect")}>Inspect document</button>
          <form
            className="draft-copy"
            onSubmit={(e) => {
              e.preventDefault();
              if (!copyName.trim()) return;
              if (clean && !confirmReviewOutput(editor.state.doc, "Open a clean copy")) return;
              duplicate?.(copyName.trim(), clean);
            }}
          >
            <input
              className="field"
              maxLength={160}
              aria-label="Copy title"
              placeholder="Title for new copy"
              value={copyName}
              onChange={(e) => setCopyName(e.target.value)}
            />
            <button disabled={!duplicate || !copyName.trim()} type="submit">
              Open as new copy
            </button>
            <label style={{ gridColumn: "1/-1" }}>
              <input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} />{" "}
              Current text without comments or revision history
            </label>
            <small>
              {duplicate
                ? "Save the copy to keep it in this matter."
                : "Save the original before copying."}
            </small>
          </form>
          <button
            onClick={() => {
              if (!confirmReviewOutput(editor.state.doc, "Download plain text")) return;
              const url = URL.createObjectURL(
                new Blob([plainDraft(editor.state.doc)], {
                  type: "text/plain;charset=utf-8",
                }),
              );
              const a = document.createElement("a");
              a.href = url;
              a.download = (title.trim().replace(/[^a-zA-Z0-9 _.()-]/g, "_") || "Draft") + ".txt";
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            Download plain text
          </button>
          <button onClick={download}>
            <FileDown />
            Download Word document
          </button>
          <button
            onClick={() => {
              if (confirmReviewOutput(editor.state.doc, "Print or save PDF")) window.print();
            }}
          >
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
          {[
            "§",
            "¶",
            "©",
            "™",
            "—",
            "–",
            "…",
            "•",
            "✓",
            "°",
            "£",
            "€",
            "±",
            "×",
            "≤",
            "≥",
            "→",
            "†",
            "‡",
            "½",
            "¼",
            "¾",
          ].map((s) => (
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
          <div className="para-tools">
            {Object.entries({
              before: "Space before",
              after: "Space after",
              firstLine: "First line",
              rightIndent: "Right indent",
            }).map(([key, label]) => {
              const value = current[key] ?? "";
              const values =
                key === "firstLine"
                  ? [-72, -36, -18, 0, 18, 36, 72]
                  : [0, 3, 6, 8, 9, 12, 15, 18, 24, 36, 48, 72];
              if (value !== "" && !values.includes(value)) values.push(value);
              return (
                <label key={key}>
                  {label}
                  <select
                    aria-label={label}
                    value={value}
                    onChange={(e) =>
                      update({ [key]: e.target.value === "" ? null : Number(e.target.value) })
                    }
                  >
                    <option value="">Default</option>
                    {values.map((n) => (
                      <option key={n} value={n}>
                        {n < 0 ? "Hanging " : ""}
                        {Math.abs(n)} pt
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
            <button
              aria-pressed={!!current["keepNext"]}
              onClick={() => update({ keepNext: !current["keepNext"] })}
            >
              Keep with next
            </button>
            <button
              aria-pressed={!!current["keepLines"]}
              onClick={() => update({ keepLines: !current["keepLines"] })}
            >
              Keep lines together
            </button>
          </div>
          <span>Left indent</span>
          {[0, 1, 2, 3].map((n) => (
            <button key={n} onClick={() => update({ inset: n })}>
              {n * 0.5}″
            </button>
          ))}
        </>
      )}
      {section === "References" && (
        <>
          <button onClick={() => show("Contents")}>Table of contents</button>
          <button onClick={() => show("Footnotes")}>Footnotes</button>
          <button onClick={() => show("Endnotes")}>Endnotes</button>
          <button onClick={() => show("Bookmarks")}>Bookmarks</button>
          <button onClick={() => show("Cross-references")}>Cross-reference</button>
          <button onClick={() => show("Index")}>Reference index</button>
          <button onClick={() => show("Sources")}>Evidence sources</button>
          <button onClick={() => insert("[Case name] [year] [court] [number] at [pinpoint]")}>
            Case citation
          </button>
          <button onClick={() => insert("[Act title] [year] ([jurisdiction]) s [section]")}>
            Legislation
          </button>
          <button onClick={() => insert("Exhibit [identifier] — [description]")}>Exhibit</button>
          <button onClick={() => insert("Annexure [identifier] — [description]")}>Annexure</button>
        </>
      )}
      {section === "Review" && (
        <>
          <button
            aria-pressed={review.tracking}
            onClick={() => {
              if (!review.tracking || !review.changes.length)
                setReview(editor, { ...review, tracking: !review.tracking });
              show("Changes");
            }}
          >
            Track Changes
          </button>
          <button aria-pressed={markup} onClick={toggleMarkup}>
            {markup ? "Hide markup" : "Show markup"}
          </button>
          <button onClick={() => show("Comments")}>New comment</button>
          <button onClick={() => show("Checks")}>Draft checks</button>
          <button onClick={() => show("Accessibility")}>Accessibility checks</button>
          <button onClick={() => show("Sources")}>
            <BookOpen />
            Matter evidence
          </button>
          <button onClick={() => show("Assistant")}>
            <SpellCheck />
            Drafting assistant
          </button>
          <DraftFind editor={editor} />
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
