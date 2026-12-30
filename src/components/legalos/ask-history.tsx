import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, History, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { askHistory, type HistoryEntry } from "@/lib/legalos/ai/history.functions";

export function AskHistory({
  firmId,
  questions,
  back,
  resume,
  restore,
}: {
  firmId: string;
  questions: string[];
  back: () => void;
  resume: (item: HistoryEntry) => void;
  restore: (prompts: string[]) => void;
}) {
  const call = useServerFn(askHistory);
  const [term, setTerm] = useState("");
  const [offset, setOffset] = useState(0);
  const [refresh, reload] = useState(0);
  const [page, setPage] = useState<{ rows: HistoryEntry[]; more: boolean }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [remove, setRemove] = useState("");
  const [preview, setPreview] = useState(false);
  const write = useRef<AbortController | null>(null);
  useEffect(() => () => write.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setPage(undefined);
    setRemove("");
    const timer = setTimeout(
      async () => {
        try {
          const result = await call({
            data: { action: "search", firmId, term, offset },
            signal: controller.signal,
          });
          if (!controller.signal.aborted) setPage(result);
        } catch {
          if (!controller.signal.aborted)
            setError("History unavailable. Check your access and try again.");
        }
      },
      term ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, offset, refresh, call, firmId]);
  async function change(id?: string) {
    if (write.current) return;
    const controller = new AbortController();
    write.current = controller;
    setBusy(true);
    setError("");
    try {
      await call({
        data: id
          ? { action: "delete", firmId, id }
          : { action: "save", firmId, id: key, questions },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!id) {
        setSaved(true);
        setPreview(false);
        setTerm("");
      } else if (id === key) {
        setSaved(false);
        setKey(crypto.randomUUID());
      }
      setOffset(0);
      reload((x) => x + 1);
    } catch {
      if (!controller.signal.aborted)
        setError("Could not confirm the change. Retry or check history.");
    } finally {
      if (!controller.signal.aborted) {
        write.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <section className="ask-matter space-y-4 text-sm" aria-label="Private chat history">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button size="sm" variant="ghost" onClick={back}>
          <ArrowLeft size={14} />
          Back to chat
        </Button>
        {questions.length > 0 && !saved && (
          <Button size="sm" disabled={busy} onClick={() => setPreview(!preview)}>
            {preview ? "Cancel save" : "Save current chat"}
          </Button>
        )}
      </div>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <History size={18} />
        Your history
      </h2>
      <p className="text-xs leading-5 text-muted-foreground">
        Private to your account in this firm. Saved searches keep up to six questions until you
        delete them. Rerun a question for current results. Matter conversations follow the matter’s
        access rules.
      </p>
      {preview && (
        <div className="rounded-xl border bg-muted/40 p-4 space-y-2">
          <strong>Review the questions to save</strong>
          <ol className="list-decimal pl-4">
            {questions.map((q, i) => (
              <li className="break-words" key={i}>
                {q}
              </li>
            ))}
          </ol>
          <p className="text-xs">
            Leave out confidential details that belong in a restricted matter. Results and document
            text are excluded.
          </p>
          <Button disabled={busy} onClick={() => void change()}>
            Save questions
          </Button>
        </div>
      )}
      {saved && <p role="status">Questions saved.</p>}
      <label className="flex items-center gap-2 rounded-xl border bg-card px-3">
        <Search size={16} />
        <input
          type="search"
          className="h-11 min-w-0 flex-1 bg-transparent"
          placeholder="Search questions, matter titles and answers"
          aria-label="Search your history"
          maxLength={120}
          disabled={busy}
          value={term}
          onChange={(e) => {
            setPage(undefined);
            setTerm(e.target.value);
            setOffset(0);
          }}
        />
      </label>
      {error && (
        <div role="alert">
          {error}{" "}
          <Button size="sm" variant="outline" onClick={() => reload((x) => x + 1)}>
            Refresh
          </Button>
        </div>
      )}
      {!page && !error && <p role="status">Searching history…</p>}
      {page && !page.rows.length && (
        <p>{term ? "No matching conversations." : "No saved conversations yet."}</p>
      )}
      {page?.rows.map((row) => (
        <article key={(row.matter ?? "firm") + row.id} className="rounded-xl border p-4 space-y-2">
          <p className="text-xs text-muted-foreground">
            {row.matter ? "Matter AI · " + row.title : "Saved search"} ·{" "}
            {new Date(row.at_time).toLocaleString("en-AU")}
          </p>
          {row.questions.map((q, i) => (
            <p key={i} className="[overflow-wrap:anywhere]">
              {q}
            </p>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => (row.matter ? resume(row) : restore(row.questions))}
            >
              {row.matter ? "Resume Matter AI" : "Restore questions"}
            </Button>
            {!row.matter &&
              (remove === row.id ? (
                <>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => void change(row.id)}
                  >
                    Delete permanently
                  </Button>
                  <button onClick={() => setRemove("")}>Cancel</button>
                </>
              ) : (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setRemove(row.id)}>
                  <Trash2 size={14} />
                  Delete
                </Button>
              ))}
          </div>
        </article>
      ))}
      <div className="flex justify-between">
        {offset > 0 && (
          <Button size="sm" disabled={busy} onClick={() => setOffset(offset - 20)}>
            Previous
          </Button>
        )}
        {page?.more && (
          <Button size="sm" disabled={busy} onClick={() => setOffset(offset + 20)}>
            Next
          </Button>
        )}
      </div>
    </section>
  );
}
