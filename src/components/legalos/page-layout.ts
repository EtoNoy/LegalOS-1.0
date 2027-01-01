import { fieldExtensions } from "./draft-fields";
import { FindHighlights } from "./draft-find";
import { NodeSelection, Selection } from "@tiptap/pm/state";
import { Extension, Node, type Editor } from "@tiptap/core";
import { TableKit } from "@tiptap/extension-table";
import Image from "@tiptap/extension-image";
import { type PageSettings } from "@/lib/legalos/drafts";

export const defaults: PageSettings = { header: "", footer: "", numbers: false, margin: 96 };
const Layout = Extension.create({
  name: "pageSettings",
  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          tracking: {
            default: null,
            parseHTML: () => null,
            renderHTML: (attrs) =>
              attrs["tracking"]
                ? { style: "letter-spacing:" + Number(attrs["tracking"]) / 20 + "pt" }
                : {},
          },
        },
      },
      {
        types: ["doc"],
        attributes: {
          sources: { default: null, rendered: false },
          layout: { default: null, rendered: false },
        },
      },
    ];
  },
  addKeyboardShortcuts() {
    return { "Mod-Enter": () => addBreak(this.editor) };
  },
});
const Break = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  renderHTML: () => ["div", { class: "manual-break", "aria-label": "Page break" }],
});
export const pageExtensions = [
  ...fieldExtensions,
  Layout,
  FindHighlights,
  Break,
  TableKit.configure({ table: { resizable: false } }),
  Image.extend({ parseHTML: () => [], addInputRules: () => [] }).configure({ allowBase64: true }),
];
export function addBreak(editor: Editor) {
  if (editor.isActive("table") || editor.isActive("listItem")) return false;
  const end = editor.state.selection.to === editor.state.doc.content.size - 1;
  return editor
    .chain()
    .focus()
    .insertContent(end ? [{ type: "pageBreak" }, { type: "paragraph" }] : { type: "pageBreak" })
    .command(({ tr }) => {
      if (tr.selection instanceof NodeSelection && tr.selection.node.type.name === "pageBreak")
        tr.setSelection(Selection.near(tr.doc.resolve(tr.selection.to)));
      return true;
    })
    .run();
}
export function setLayout(editor: Editor, settings: PageSettings | null) {
  editor.view.dispatch(editor.state.tr.setDocAttribute("layout", settings));
}
export function settings(editor: Editor): PageSettings {
  return editor.state.doc.attrs["layout"] ?? defaults;
}
