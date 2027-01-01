import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { it, expect } from "vitest";
import { reviewOf, setReview, decide, RevisionEngine } from "./revision-engine";
import { draftBody } from "@/lib/legalos/drafts";

function create() {
  const editor = new Editor({
    extensions: [RevisionEngine.configure({ name: "Reviewer" }), StarterKit],
    content: "<p>Alpha</p><p>Beta</p><p>Gamma</p>",
  });
  setReview(editor, { tracking: true, changes: [], threads: [] });
  return editor;
}
it("separates non-adjacent changes, accepts one, rejects the other and supports undo", () => {
  const e = create();
  e.commands.insertContentAt(2, "1");
  e.commands.insertContentAt(16, "2");
  expect(reviewOf(e.state.doc).changes).toHaveLength(2);
  expect(draftBody.safeParse(e.getJSON()).success).toBe(true);
  decide(e, false, 0);
  decide(e, true);
  expect(e.state.doc.textContent).toBe("A1lphaBetaGamma");
  e.commands.undo();
  expect(reviewOf(e.state.doc).changes).toHaveLength(1);
  e.commands.redo();
  expect(reviewOf(e.state.doc).changes).toHaveLength(0);
  e.destroy();
});
it("restores deleted formatted blocks and tracks later insertions", () => {
  const e = create();
  const baseline = e.state.doc.content;
  e.commands.deleteRange({ from: 0, to: 7 });
  expect(reviewOf(e.state.doc).changes[0]?.count).toBe(0);
  e.commands.insertContentAt(e.state.doc.content.size, {
    type: "paragraph",
    content: [{ type: "text", text: "Delta" }],
  });
  decide(e, true);
  expect(e.state.doc.content.eq(baseline)).toBe(true);
  e.destroy();
});
it("maps comment ranges as text moves and detaches deleted anchors", () => {
  const e = create();
  setReview(e, {
    tracking: false,
    changes: [],
    threads: [
      {
        quote: "Beta",
        from: 8,
        to: 12,
        resolved: false,
        messages: [{ text: "Read", by: "Me", at: new Date().toISOString() }],
      },
    ],
  });
  e.commands.insertContentAt(1, "123");
  expect(reviewOf(e.state.doc).threads[0]).toMatchObject({ from: 11, to: 15 });
  e.commands.deleteRange({ from: 11, to: 15 });
  const t = reviewOf(e.state.doc).threads[0]!;
  expect(t.from).toBe(t.to);
  e.destroy();
});
