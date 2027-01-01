import { Extension, type Editor } from "@tiptap/core";
import { Plugin, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Fragment, type Node } from "@tiptap/pm/model";
import { isHistoryTransaction, closeHistory } from "@tiptap/pm/history";
import { diffArrays } from "diff";
import type { DraftReview } from "@/lib/legalos/drafts";

export type Change = DraftReview["changes"][number];
export type Thread = DraftReview["threads"][number];
export const reviewOf = (doc: Node): DraftReview =>
  doc.attrs["review"] ?? { tracking: false, threads: [], changes: [] };
// A clean output contains proposed text, not a redline. Confirm before discarding review context.
export function confirmReviewOutput(doc: Node, action: string): boolean {
  const { changes, threads } = reviewOf(doc);
  if (!changes.length && !threads.length) return true;
  const open = threads.filter((thread) => !thread.resolved).length;
  return window.confirm(
    `${action}? Current text includes ${changes.length} pending change group(s). ` +
      `${threads.length} comment thread(s) (${open} open) and revision history will not be included. ` +
      "Review changes and comments first if this is intended as a final document.",
  );
}
export const stamp = (name: string) => ({ by: name.slice(0, 100), at: new Date().toISOString() });
export function boundary(doc: Node, index: number) {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  return pos;
}
function mapThreads(threads: Thread[], tr: Transaction) {
  return threads.map((t) => {
    if (t.from > tr.before.content.size || t.to > tr.before.content.size || t.from >= t.to)
      return { ...t, from: 0, to: 0 };
    const from = tr.mapping.map(t.from, 1),
      to = tr.mapping.map(t.to, -1);
    return { ...t, from, to: Math.max(from, to) };
  });
}
// Store only changed runs of top-level blocks. Lists and tables stay structurally intact.
function changes(old: Node, doc: Node, prior: Change[], name: string) {
  const original = [...old.content.content];
  for (const c of [...prior].reverse())
    original.splice(c.index, c.count, ...c.before.map((n) => doc.type.schema.nodeFromJSON(n)));
  const current = [...doc.content.content];
  let prefix = 0,
    suffix = 0;
  const limit = Math.min(original.length, current.length);
  while (prefix < limit && original[prefix]!.eq(current[prefix]!)) prefix++;
  while (
    suffix < limit - prefix &&
    original[original.length - 1 - suffix]!.eq(current[current.length - 1 - suffix]!)
  )
    suffix++;
  const removed = original.slice(prefix, original.length - suffix);
  const added = current.slice(prefix, current.length - suffix);
  const parts = diffArrays(removed, added, {
    comparator: (a, b) => a.eq(b),
    maxEditLength: 160,
  });
  const next: Change[] = [];
  let index = prefix,
    entry: Change | undefined;
  for (const part of parts ?? [
    { removed: true, added: false, value: removed },
    { removed: false, added: true, value: added },
  ]) {
    if (!part.added && !part.removed) {
      entry = undefined;
      index += part.value.length;
      continue;
    }
    if (!entry) {
      entry = { index, count: 0, before: [], ...stamp(name) };
      next.push(entry);
    }
    if (part.removed) entry.before = part.value.map((n) => n.toJSON());
    if (part.added) {
      entry.count += part.value.length;
      index += part.value.length;
    }
  }
  const used = new Set<Change>();
  for (const c of next) {
    const previous = prior.find(
      (p) =>
        !used.has(p) &&
        p.count === c.count &&
        JSON.stringify(p.before) === JSON.stringify(c.before) &&
        current
          .slice(c.index, c.index + c.count)
          .every((n, i) => n === old.content.content[p.index + i]),
    );
    if (previous) {
      used.add(previous);
      c.at = previous.at;
      c.by = previous.by;
    }
  }
  return next;
}
const manual = "legalReviewDecision";
export const RevisionEngine = Extension.create({
  name: "revisionEngine",
  addOptions: () => ({ name: "Reviewer" }),
  addGlobalAttributes() {
    return [{ types: ["doc"], attributes: { review: { default: null, rendered: false } } }];
  },
  addProseMirrorPlugins() {
    const name = this.options.name;
    return [
      new Plugin({
        appendTransaction(transactions, old, state) {
          const review = reviewOf(old.doc);
          if (
            (!review.tracking && !review.threads.length) ||
            transactions.some((tr) => tr.getMeta(manual) || isHistoryTransaction(tr)) ||
            state.doc.content.eq(old.doc.content)
          )
            return null;
          const threads = transactions.reduce((all, tr) => mapThreads(all, tr), review.threads);
          return state.tr
            .setDocAttribute("review", {
              ...review,
              threads,
              changes: review.tracking
                ? changes(old.doc, state.doc, review.changes, name)
                : review.changes,
            })
            .setMeta(manual, true);
        },
        props: {
          decorations(state) {
            const { doc } = state,
              review = reviewOf(doc),
              marks: Decoration[] = [];
            for (const t of review.threads)
              if (!t.resolved && t.from < t.to && t.to <= doc.content.size)
                marks.push(Decoration.inline(t.from, t.to, { class: "thread-mark" }));
            if (review.changes.length) {
              const positions = [0];
              doc.forEach((n, pos) => positions.push(pos + n.nodeSize));
              for (const c of review.changes) {
                for (let i = c.index; i < c.index + c.count; i++)
                  marks.push(
                    Decoration.node(positions[i]!, positions[i + 1]!, { class: "revision-mark" }),
                  );
                if (!c.count)
                  marks.push(
                    Decoration.widget(positions[c.index]!, () => {
                      const tag = document.createElement("span");
                      tag.className = "revision-deletion";
                      tag.textContent = "Deletion pending";
                      return tag;
                    }),
                  );
              }
            }
            return DecorationSet.create(doc, marks);
          },
        },
      }),
    ];
  },
});
export function setReview(editor: Editor, review: DraftReview) {
  editor.view.dispatch(
    closeHistory(editor.state.tr).setDocAttribute("review", review).setMeta(manual, true),
  );
}
export function decide(editor: Editor, reject: boolean, only?: number) {
  const { doc } = editor.state,
    r = reviewOf(doc);
  const tr = closeHistory(editor.state.tr),
    remaining: Change[] = [];
  let delta = 0;
  r.changes.forEach((c, i) => {
    if (only !== undefined && i !== only) {
      remaining.push({ ...c, index: c.index + delta });
      return;
    }
    if (!reject) return;
    const from = boundary(doc, c.index),
      to = boundary(doc, c.index + c.count);
    const content = Fragment.fromArray(c.before.map((n) => doc.type.schema.nodeFromJSON(n)));
    tr.replaceWith(tr.mapping.map(from), tr.mapping.map(to), content);
    delta += c.before.length - c.count;
  });
  tr.setDocAttribute("review", {
    ...r,
    threads: mapThreads(r.threads, tr),
    changes: remaining,
  }).setMeta(manual, true);
  editor.view.dispatch(tr);
}
