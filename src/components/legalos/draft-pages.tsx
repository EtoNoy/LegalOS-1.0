import type { Editor } from "@tiptap/core";
import { settings, setLayout, addBreak } from "./page-layout";
import { EditorContent, useEditorState } from "@tiptap/react";
import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { draftBody, type PageSettings } from "@/lib/legalos/drafts";

const width = (210 * 96) / 25.4,
  height = (297 * 96) / 25.4,
  gap = 24,
  stride = width + gap;
const literal = (text: string) =>
  '"' + Array.from(text, (c) => "\\" + c.codePointAt(0)!.toString(16) + " ").join("") + '"';
export function DraftPages({
  editor,
  zoom,
  flow,
  fit,
  setFit,
  ruler,
}: {
  editor: Editor;
  zoom: number;
  ruler: boolean;
  flow: boolean;
  fit: boolean;
  setFit: (value: boolean) => void;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(height);
  const [count, setCount] = useState(1);
  const [page, setPage] = useState(1);
  const [available, setAvailable] = useState(width);
  const doc = useEditorState({ editor, selector: ({ editor: e }) => e.state.doc });
  const { header, footer, numbers, margin } = settings(editor);
  const scale =
    fit && !flow
      ? Math.min(1, available / width, room / (height + (ruler ? 30 : 0)))
      : (Math.min(1, available / width) * zoom) / 100;
  useLayoutEffect(() => {
    const el = scroll.current!;
    const resize = () => {
      setAvailable(Math.max(200, el.clientWidth - 32));
      setRoom(Math.max(100, el.clientHeight - 34));
    };
    resize();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (flow) return;
    const el = editor.view.dom;
    const measure = () => {
      const n = Math.max(1, Math.round((el.scrollWidth + 2 * margin + gap) / stride));
      setCount(n);
      setPage((v) => Math.min(n, v));
    };
    measure();
    el.addEventListener("load", measure, true);
    document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      el.removeEventListener("load", measure, true);
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [editor, doc, margin, flow]);
  const lastPage = useRef(page);
  useLayoutEffect(() => {
    lastPage.current = page;
  }, [page]);
  useLayoutEffect(() => {
    const el = scroll.current!;
    if (!flow) el.scrollLeft = (lastPage.current - 1) * stride * scale;
  }, [scale, flow]);
  useLayoutEffect(() => {
    const el = scroll.current!;
    el.scrollTop = 0;
    if (flow) el.scrollLeft = 0;
    const caret = editor.view.domAtPos(editor.state.selection.head).node;
    const target = caret instanceof Element ? caret : caret.parentElement;
    if (target && target !== editor.view.dom)
      target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [editor, flow]);
  function go(n: number) {
    scroll.current?.scrollTo({ left: (n - 1) * stride * scale, top: 0 });
    setPage(n);
  }
  return (
    <>
      {!flow && (
        <div className="page-switch">
          <button aria-label="Previous page" disabled={page <= 1} onClick={() => go(page - 1)}>
            <ChevronLeft size={16} />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const field = e.currentTarget.elements.namedItem("page") as HTMLInputElement;
              go(field.valueAsNumber);
              field.blur();
            }}
          >
            Page{" "}
            <input
              key={page}
              name="page"
              aria-label="Go to page"
              type="number"
              min={1}
              max={count}
              required
              defaultValue={page}
              onFocus={(e) => e.currentTarget.select()}
              onBlur={(e) => {
                e.currentTarget.value = String(page);
              }}
            />{" "}
            of {count}
          </form>
          <button aria-label="Next page" disabled={page >= count} onClick={() => go(page + 1)}>
            <ChevronRight size={16} />
          </button>
          <button aria-pressed={fit} onClick={() => setFit(!fit)}>
            {fit ? "Fit width" : "Fit page"}
          </button>
        </div>
      )}
      <div
        className={"draft-scroll paged" + (flow ? " continuous" : "")}
        style={{ "--reading-scale": zoom / 100 } as React.CSSProperties}
        ref={scroll}
        onScroll={(e) =>
          !flow &&
          setPage(
            Math.max(
              1,
              Math.min(count, 1 + Math.round(e.currentTarget.scrollLeft / (stride * scale))),
            ),
          )
        }
      >
        <div
          className="sheet-track"
          style={{
            width: (count * stride - gap) * scale,
            height: (height + (ruler ? 30 : 0)) * scale,
          }}
        >
          <div
            className="sheet-flow"
            style={{
              width: count * stride - gap,
              height,
              transform: "scale(" + scale + ")",
              top: ruler ? 30 * scale : 0,
            }}
          >
            {!flow &&
              Array.from({ length: count }, (_, i) => (
                <div
                  className="sheet"
                  key={i}
                  aria-hidden="true"
                  style={{ left: i * stride, width, height, paddingInline: margin }}
                >
                  {ruler && (
                    <div className="paper-ruler" style={{ paddingInline: margin }}>
                      {Array.from({ length: 17 }, (_, j) => (
                        <span key={j}>{j}</span>
                      ))}
                    </div>
                  )}
                  <div className="running-head" style={{ height: margin }}>
                    {header}
                  </div>
                  <div className="running-foot" style={{ height: margin }}>
                    <span>{footer}</span>
                    {numbers && (
                      <span>
                        {i + 1} / {count}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            <EditorContent
              editor={editor}
              className="legal-paper"
              style={{
                top: margin,
                left: margin,
                width: width - 2 * margin,
                height: height - 2 * margin,
                columnGap: gap + 2 * margin,
              }}
            />
          </div>
        </div>
      </div>
      {typeof CSSPageRule !== "undefined" && (
        <style>
          {"@page legalDraft { size:A4; margin:" +
            margin +
            "px; @top-left {font:10pt Arial;content:" +
            literal(header) +
            "} @bottom-left {font:10pt Arial;content:" +
            literal(footer) +
            "} @bottom-right {font:10pt Arial;content:" +
            (numbers ? 'counter(page) " / " counter(pages)' : "none") +
            "} }"}
        </style>
      )}
    </>
  );
}

async function insertPicture(file: File, editor: Editor) {
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ratio = Math.min(1, 960 / bitmap.width, 1120 / bitmap.height);
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const w = Math.max(
      1,
      Math.min(480, canvas.width, Math.round((560 * canvas.width) / canvas.height)),
    );
    const attrs = {
      src: canvas.toDataURL("image/jpeg", 0.8),
      alt: file.name.slice(0, 100),
      title: null,
      width: w,
      height: Math.max(1, Math.round((w * canvas.height) / canvas.width)),
    };
    if (
      editor.isDestroyed ||
      editor.isActive("table") ||
      editor.isActive("listItem") ||
      !draftBody.safeParse({
        type: "doc",
        content: [...(editor.getJSON().content ?? []), { type: "image", attrs }],
      }).success
    )
      throw Error();
    editor.chain().focus().insertContent({ type: "image", attrs }).run();
  } finally {
    bitmap.close();
  }
}
export function PageTools({ editor, section }: { editor: Editor; section: string }) {
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(false);
  const { layout, table, img, list } = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      layout: settings(e),
      table: e.isActive("table"),
      img: e.isActive("image"),
      list: e.isActive("listItem"),
    }),
  });
  const update = (v: Partial<PageSettings>) => setLayout(editor, { ...layout, ...v });
  if (section === "Layout")
    return (
      <>
        <label>
          Margins{" "}
          <select
            aria-label="Margins"
            value={layout.margin}
            onChange={(e) => update({ margin: Number(e.target.value) as PageSettings["margin"] })}
          >
            <option value={48}>Narrow</option>
            <option value={72}>Moderate</option>
            <option value={96}>Normal</option>
          </select>
        </label>
        <input
          className="field"
          aria-label="Header"
          placeholder="Header"
          maxLength={60}
          value={layout.header}
          onChange={(e) => update({ header: e.target.value })}
        />
        <input
          className="field"
          aria-label="Footer"
          placeholder="Footer"
          maxLength={60}
          value={layout.footer}
          onChange={(e) => update({ footer: e.target.value })}
        />
        <label>
          <input
            type="checkbox"
            checked={layout.numbers}
            onChange={(e) => update({ numbers: e.target.checked })}
          />{" "}
          Page numbers
        </label>
      </>
    );
  if (section !== "Insert") return null;
  return (
    <>
      <button disabled={table || list} onClick={() => addBreak(editor)}>
        Page break
      </button>
      <button
        disabled={table || list}
        onClick={() =>
          editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
        }
      >
        Table
      </button>
      {table && (
        <>
          <button onClick={() => editor.chain().focus().addRowAfter().run()}>Add row</button>
          <button onClick={() => editor.chain().focus().addColumnAfter().run()}>Add column</button>
          <button onClick={() => editor.chain().focus().deleteRow().run()}>Delete row</button>
          <button onClick={() => editor.chain().focus().deleteColumn().run()}>Delete column</button>
          <button onClick={() => editor.chain().focus().deleteTable().run()}>Remove table</button>
        </>
      )}
      <input
        hidden
        ref={file}
        type="file"
        accept="image/png,image/jpeg"
        aria-label="Insert image"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          setError(false);
          if (f) void insertPicture(f, editor).catch(() => setError(true));
        }}
      />
      <button disabled={table || list} onClick={() => file.current?.click()}>
        Picture
      </button>
      {img && (
        <button onClick={() => editor.chain().focus().deleteSelection().run()}>
          Remove picture
        </button>
      )}
      {error && (
        <span role="alert">
          Use a smaller PNG or JPEG and place the cursor outside tables and lists.
        </span>
      )}
    </>
  );
}
