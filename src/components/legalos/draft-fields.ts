import { Extension, Node, type Editor } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

type Heading = { pos: number; label: string; anchor?: string; level: number };
export function collectFields(doc: PMNode) {
  const headings: Heading[] = [],
    bookmarks: Heading[] = [],
    notes: { pos: number; note: string; kind: string }[] = [],
    links: { pos: number; target: string }[] = [],
    contents: { pos: number; depth: number }[] = [];
  doc.descendants((node, pos) => {
    switch (node.type.name) {
      case "heading":
        headings.push({
          pos,
          label: node.textContent.trim() || "Untitled heading",
          level: node.attrs["level"],
          anchor: node.attrs["anchor"],
        });
        break;
      case "paragraph":
        if (node.attrs["bookmark"]) {
          const { id, label } = node.attrs["bookmark"];
          bookmarks.push({ pos, anchor: id, label, level: 0 });
        }
        break;
      case "endnote":
      case "footnote":
        notes.push({ pos, kind: node.type.name, note: node.attrs["note"] });
        break;
      case "crossReference":
        links.push({ pos, target: node.attrs["target"] });
        break;
      case "contents":
        contents.push({ pos, depth: node.attrs["depth"] });
    }
  });
  return { headings, notes, links, contents, bookmarks };
}
function jump(editor: Editor, pos: number) {
  editor
    .chain()
    .focus()
    .setTextSelection(pos + 1)
    .scrollIntoView()
    .run();
}
const contents = Node.create({
  name: "contents",
  group: "block",
  atom: true,
  addAttributes: () => ({ depth: { default: 3, rendered: false } }),
  renderHTML: () => ["div", { class: "auto-contents" }, "Contents"],
  addNodeView() {
    return ({ node, editor }) => {
      const dom = document.createElement("div");
      dom.className = "auto-contents";
      dom.contentEditable = "false";
      let previous = "";
      const refresh = () => {
        const headings = collectFields(editor.state.doc).headings.filter(
          (h) => h.level <= node.attrs["depth"],
        );
        const fingerprint = JSON.stringify(headings);
        if (previous === fingerprint) return;
        previous = fingerprint;
        const title = document.createElement("strong");
        title.textContent = "Contents";
        dom.replaceChildren(title);
        if (!headings.length) dom.append(" Apply heading styles to build the contents.");
        for (const h of headings) {
          const button = document.createElement("button");
          button.type = "button";
          button.style.paddingLeft = (h.level - 1) * 14 + "px";
          button.dataset["headingPos"] = String(h.pos);
          const label = document.createElement("span");
          label.textContent = h.label;
          button.append(label);
          button.onclick = () => jump(editor, h.pos);
          dom.append(button);
        }
      };
      refresh();
      editor.on("update", refresh);
      return {
        dom,
        stopEvent: (event) => event.target instanceof HTMLButtonElement,
        destroy: () => {
          editor.off("update", refresh);
        },
      };
    };
  },
});
const footnote = Node.create({
  name: "footnote",
  inline: true,
  group: "inline",
  atom: true,
  marks: "",
  addAttributes: () => ({ note: { default: "", rendered: false } }),
  renderHTML: () => ["sup", { class: "note-marker" }],
  renderText: ({ node }) => " [" + node.attrs["note"] + "]",
});
const crossReference = Node.create({
  name: "crossReference",
  inline: true,
  group: "inline",
  atom: true,
  marks: "",
  addAttributes: () => ({ target: { default: null, rendered: false } }),
  renderHTML: () => ["span", { class: "heading-link" }],
  renderText: () => "[Heading reference]",
});
const links = Extension.create({
  name: "linkedHeadings",
  addGlobalAttributes: () => [
    {
      types: ["paragraph"],
      attributes: { bookmark: { default: null, rendered: false, keepOnSplit: false } },
    },
    {
      types: ["heading"],
      attributes: { anchor: { default: null, rendered: false, keepOnSplit: false } },
    },
  ],
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        props: {
          handleClickOn(_view, _pos, node, _start, event) {
            if (node.type.name !== "crossReference" || !(event.ctrlKey || event.metaKey))
              return false;
            const fields = collectFields(editor.state.doc);
            const found = [...fields.headings, ...fields.bookmarks].filter(
              (h) => h.anchor === node.attrs["target"],
            );
            if (found.length !== 1) return false;
            jump(editor, found[0]!.pos);
            return true;
          },
          decorations({ doc }) {
            const { headings, links, notes: allNotes, bookmarks } = collectFields(doc);
            const result: Decoration[] = [];
            for (const link of links) {
              const targets = [...headings, ...bookmarks].filter((h) => h.anchor === link.target);
              const label =
                targets.length === 1 ? targets[0]!.label : "[Missing or ambiguous heading]";
              result.push(
                Decoration.node(link.pos, link.pos + 1, {
                  "data-label": label,
                  "aria-label": label,
                  title: "Ctrl or Command + click to follow heading",
                }),
              );
            }
            for (const kind of ["footnote", "endnote"]) {
              const notes = allNotes.filter((n) => n.kind === kind);
              const prefix = kind === "footnote" ? "" : "E";
              notes.forEach(({ pos, note }, i) =>
                result.push(
                  Decoration.node(pos, pos + 1, {
                    "data-label": prefix + String(i + 1),
                    title: note,
                    "aria-label": kind + " " + (i + 1) + ": " + note,
                  }),
                ),
              );
              if (notes.length)
                result.push(
                  Decoration.widget(
                    doc.content.size,
                    () => {
                      const list = document.createElement("ol");
                      list.className = "document-notes";
                      list.setAttribute(
                        "aria-label",
                        kind === "footnote" ? "Footnotes" : "Endnotes",
                      );
                      list.dataset["kind"] = kind;
                      notes.forEach(({ note, pos }) => {
                        const item = document.createElement("li");
                        item.textContent = note;
                        item.onclick = () =>
                          editor.chain().focus().setNodeSelection(pos).scrollIntoView().run();
                        list.append(item);
                      });
                      return list;
                    },
                    { side: 1, key: JSON.stringify(notes) },
                  ),
                );
            }
            return DecorationSet.create(doc, result);
          },
        },
      }),
    ];
  },
});
export const fieldExtensions = [
  contents,
  footnote,
  footnote.extend({ name: "endnote" }),
  crossReference,
  links,
];

// Render only visible text and note bodies. Never serialize the review attribute into downloads.
export function plainDraft(doc: PMNode) {
  const { headings, bookmarks, notes } = collectFields(doc);
  const targets = [...headings, ...bookmarks];
  let f = 0,
    e = 0;
  const text = doc.textBetween(0, doc.content.size, "\n", (node) => {
    switch (node.type.name) {
      case "contents":
        return [
          "Contents",
          ...headings.filter((h) => h.level <= node.attrs["depth"]).map((h) => h.label),
        ].join("\n");
      case "crossReference": {
        const matching = targets.filter((h) => h.anchor === node.attrs["target"]);
        return matching.length === 1 ? matching[0]!.label : "[Missing or ambiguous heading]";
      }
      case "footnote":
        return "[" + ++f + "]";
      case "endnote":
        return "[E" + ++e + "]";
      case "hardBreak":
        return "\n";
      case "image":
        return "[Picture: " + node.attrs["alt"] + "]";
      case "pageBreak":
        return "\f";
      default:
        return "";
    }
  });
  return [
    text,
    ...["footnote", "endnote"].flatMap((kind) =>
      notes
        .filter((n) => n.kind === kind)
        .map((n, i) => "[" + (kind === "endnote" ? "E" : "") + (i + 1) + "] " + n.note),
    ),
  ].join("\n");
}
