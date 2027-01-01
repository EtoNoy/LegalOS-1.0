import type { Editor } from "@tiptap/core";
import { settings, setLayout, addBreak } from "./page-layout";
import { EditorContent, useEditorState } from "@tiptap/react";
import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { draftBody, type PageSettings } from "@/lib/legalos/drafts";

import { presets, paperName, rotate, twips, mm, type Paper } from "@/lib/legalos/paper";
const gap = 24;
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
  const fallback =
    !flow &&
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    !CSS.supports("column-wrap", "wrap");
  flow = flow || fallback;
  const paper = settings(editor).paper ?? presets.A4;
  const width = paper.w / 15,
    height = paper.h / 15,
    stride = height + gap + (ruler ? 30 : 0);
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
      const n = Math.max(
        1,
        Math.ceil((el.scrollHeight + stride - height + 2 * margin - 1) / stride),
      );
      setCount(n);
      // Screen-only page references. Printing uses a separate pagination engine.
      const origin = el.getBoundingClientRect().top;
      const entries = Array.from(
        el.querySelectorAll<HTMLElement>(".auto-contents [data-heading-pos]"),
      ).map((button) => {
        const heading = editor.view.nodeDOM(Number(button.dataset["headingPos"]));
        const y = heading instanceof Element ? heading.getClientRects()[0]?.top : undefined;
        const num = y === undefined ? null : 1 + Math.floor((y - origin + 1) / (stride * scale));
        return { button, num };
      });
      for (const { button, num } of entries) {
        if (num && num > 0 && num <= n) button.dataset["sheet"] = String(num);
        else delete button.dataset["sheet"];
      }
      setPage((v) => Math.min(n, v));
    };
    measure();
    const frame = window.requestAnimationFrame?.(measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(el);
    el.addEventListener("load", measure, true);
    document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      window.cancelAnimationFrame?.(frame);
      observer?.disconnect();
      el.removeEventListener("load", measure, true);
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [editor, doc, margin, flow, stride, height, scale]);
  const lastPage = useRef(page);
  useLayoutEffect(() => {
    lastPage.current = page;
  }, [page]);
  useLayoutEffect(() => {
    const el = scroll.current!;
    if (!flow) el.scrollTop = (lastPage.current - 1) * stride * scale;
  }, [scale, flow, stride]);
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
    scroll.current?.scrollTo({ top: (n - 1) * stride * scale, left: 0 });
    setPage(n);
  }
  return (
    <>
      {fallback && <small>Continuous view on this browser. Use Print to preview pages.</small>}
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
              Math.min(
                count,
                1 +
                  Math.floor(
                    (e.currentTarget.scrollTop +
                      Math.min(e.currentTarget.clientHeight, stride * scale) / 2) /
                      (stride * scale),
                  ),
              ),
            ),
          )
        }
      >
        <div
          className="sheet-track"
          style={{
            width: width * scale,
            height: (count * stride - gap) * scale,
          }}
        >
          <div
            className="sheet-flow"
            style={{
              width,
              height: count * stride - gap,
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
                  style={{ top: i * stride, width, height, paddingInline: margin }}
                >
                  {ruler && (
                    <div
                      className="paper-ruler"
                      style={{
                        paddingInline: margin,
                        maxWidth: "none",
                        justifyContent: "flex-start",
                        background: "white",
                      }}
                    >
                      {Array.from(
                        { length: 1 + Math.floor(((width - 2 * margin) * 2.54) / 96) },
                        (_, j) => (
                          <span style={{ flex: "0 0 1cm" }} key={j}>
                            {j}
                          </span>
                        ),
                      )}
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
              style={
                {
                  top: margin,
                  left: margin,
                  width: width - 2 * margin,
                  height: "auto",
                  "--page-body": height - 2 * margin + "px",
                  "--row-gap": stride - height + 2 * margin + "px",
                } as React.CSSProperties
              }
            />
          </div>
        </div>
      </div>
      {typeof CSSPageRule !== "undefined" && (
        <style>
          {"@page legalDraft { size:" +
            mm(paper.w) +
            "mm " +
            mm(paper.h) +
            "mm; margin:" +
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
  const [rows, setRows] = useState(3),
    [cols, setCols] = useState(3),
    [header, setHeader] = useState(true);
  const { layout, table, img, list, picture, columns } = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      layout: settings(e),
      table: e.isActive("table"),
      img: e.isActive("image"),
      picture: e.getAttributes("image"),
      columns: (() => {
        const { $from } = e.state.selection;
        for (let i = $from.depth; i > 0; i--)
          if ($from.node(i).type.name === "table") return $from.node(i).firstChild?.childCount ?? 0;
        return 0;
      })(),
      list: e.isActive("listItem"),
    }),
  });
  const update = (v: Partial<PageSettings>) => setLayout(editor, { ...layout, ...v });
  if (section === "Layout")
    return (
      <>
        <PaperTools
          key={JSON.stringify(layout.paper)}
          paper={layout.paper ?? presets.A4}
          apply={(paper) => update({ paper })}
        />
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
      {!table && (
        <>
          <label>
            Rows{" "}
            <select
              aria-label="Table rows"
              value={rows}
              onChange={(e) => setRows(Number(e.target.value))}
            >
              {Array.from({ length: 30 }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
          <label>
            Columns{" "}
            <select
              aria-label="Table columns"
              value={cols}
              onChange={(e) => setCols(Number(e.target.value))}
            >
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
          <label>
            <input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} />
            Header row
          </label>
          <button
            disabled={list}
            onClick={() =>
              editor.chain().focus().insertTable({ rows, cols, withHeaderRow: header }).run()
            }
          >
            Table
          </button>
        </>
      )}
      {table && (
        <>
          <button onClick={() => editor.chain().focus().toggleHeaderRow().run()}>
            Toggle header row
          </button>
          <button onClick={() => editor.chain().focus().addRowBefore().run()}>Row above</button>
          <button onClick={() => editor.chain().focus().addRowAfter().run()}>Add row</button>
          <button
            disabled={columns >= 32}
            onClick={() => editor.chain().focus().addColumnBefore().run()}
          >
            Column left
          </button>
          <button
            disabled={columns >= 32}
            onClick={() => editor.chain().focus().addColumnAfter().run()}
          >
            Add column
          </button>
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
        <>
          <label>
            Alt text{" "}
            <input
              className="field"
              aria-label="Picture description"
              maxLength={100}
              value={picture["alt"] ?? ""}
              onChange={(e) => editor.commands.updateAttributes("image", { alt: e.target.value })}
            />
          </label>
          <label>
            Width {picture["width"]} px{" "}
            <input
              type="range"
              min={1}
              max={Math.max(
                1,
                Math.min(480, Math.floor((560 * picture["width"]) / picture["height"])),
              )}
              aria-label="Picture width"
              value={picture["width"]}
              onChange={(e) => {
                const width = Number(e.target.value);
                editor.commands.updateAttributes("image", {
                  width,
                  height: Math.max(1, Math.round((width * picture["height"]) / picture["width"])),
                });
              }}
            />
          </label>
          <button onClick={() => editor.chain().focus().deleteSelection().run()}>
            Remove picture
          </button>
        </>
      )}
      {error && (
        <span role="alert">
          Use a smaller PNG or JPEG and place the cursor outside tables and lists.
        </span>
      )}
    </>
  );
}

function PaperTools({ paper, apply }: { paper: Paper; apply: (paper: Paper) => void }) {
  const landscape = paper.w > paper.h;
  const [custom, setCustom] = useState(paperName(paper) === "Custom");
  return (
    <>
      <label>
        Paper{" "}
        <select
          aria-label="Paper size"
          value={custom ? "Custom" : paperName(paper)}
          onChange={(e) => {
            const name = e.target.value;
            setCustom(name === "Custom");
            if (name === "Custom") return;
            const next = presets[name as keyof typeof presets];
            apply(landscape ? rotate(next) : next);
          }}
        >
          {Object.keys(presets).map((k) => (
            <option key={k}>{k}</option>
          ))}
          <option>Custom</option>
        </select>
      </label>
      <label>
        Orientation{" "}
        <select
          aria-label="Orientation"
          value={landscape ? "Landscape" : "Portrait"}
          onChange={() => apply(rotate(paper))}
        >
          <option>Portrait</option>
          <option>Landscape</option>
        </select>
      </label>
      {custom && (
        <form
          className="paper-size"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            apply({ w: twips(Number(data.get("w"))), h: twips(Number(data.get("h"))) });
          }}
        >
          {(["w", "h"] as const).map((key) => (
            <label key={key}>
              {key === "w" ? "Width" : "Height"}
              <input
                aria-label={key === "w" ? "Width in mm" : "Height in mm"}
                name={key}
                type="number"
                min={180}
                max={500}
                step="0.01"
                defaultValue={mm(paper[key])}
                required
              />
              mm
            </label>
          ))}
          <button type="submit">Apply size</button>
        </form>
      )}
    </>
  );
}
