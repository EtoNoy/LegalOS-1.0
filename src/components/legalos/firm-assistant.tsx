import { evidenceCue } from "@/lib/legalos/ai/firm-evidence";
import { useCallback, lazy, Suspense, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUp, Sparkles } from "lucide-react";
import { discoverWorkspace, searchFirmEvidence } from "@/lib/legalos/ai/search.functions";
import { discoveryRequest, type Hit } from "@/lib/legalos/ai/discovery";
import { Button } from "@/components/ui/button";
import type { GlobalSearchRequest } from "./global-search-context";

const Matter = lazy(async () => ({ default: (await import("./matter-search")).MatterSearch }));
type Evidence = Awaited<ReturnType<typeof searchFirmEvidence>>;
type Turn = {
  question: string;
  filter?: string;
  answer?: string;
  task?: string;
  records: Hit[];
  evidence: Evidence;
  failures: string[];
  indexed: boolean;
};
type Counts = {
  overdueTasks: number;
  newEnquiries: number;
  unresolvedCourtDates: number;
  overdueInvoices: number;
  canViewBilling: boolean;
};

export default function FirmAssistant({
  firmId,
  legal,
  open,
  counts,
  reviewTask,
}: {
  firmId: string;
  legal: boolean;
  open: (request: GlobalSearchRequest) => void;
  counts?: Counts | undefined;
  reviewTask: (title: string) => void;
}) {
  const discover = useServerFn(discoverWorkspace);
  const evidence = useServerFn(searchFirmEvidence);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState("");
  const [indexed, setIndexed] = useState(false);
  const [refine, setRefine] = useState("");
  const [matter, setMatter] = useState<{ id: string; name: string; prompt: string }>();
  const request = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [expired, setExpired] = useState(false);
  const cancel = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setPending("");
  }, []);
  const clear = useCallback(() => {
    setIndexed(false);
    cancel();
    setTurns([]);
    setRefine("");
    setQuestion("");
    setMatter(undefined);
    setExpired(false);
  }, [cancel]);
  useEffect(() => {
    const hide = () => {
      clear();
      setExpired(true);
    };
    const visibility = () => {
      if (document.hidden) hide();
    };
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      request.current?.abort();
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [clear]);
  useEffect(() => {
    if (!turns.length && !pending && !matter && !question) return;
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        clear();
        setExpired(true);
      }, 120000);
    };
    reset();
    const events = ["pointerdown", "keydown", "wheel", "touchmove"];
    events.forEach((event) => window.addEventListener(event, reset));
    return () => {
      clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, reset));
    };
  }, [turns, pending, matter, question, clear]);
  useEffect(() => {
    log.current?.lastElementChild?.scrollIntoView?.({ block: "nearest" });
  }, [turns, pending]);
  const prompt = [refine, question.trim()].filter(Boolean).join(" ");
  async function send() {
    if (request.current || !question.trim() || prompt.length < 2 || prompt.length > 500) return;
    const task = /^(?:please )?(?:create|add|draft) (?:a )?task(?: to|:)?\s+(.+)$/i
      .exec(prompt)?.[1]
      ?.trim();
    const metric =
      /^(?:how many |count )(overdue tasks|new enquiries|unresolved court dates|overdue invoices)(?: (?:are there|do we have))?\??$/i
        .exec(prompt)?.[1]
        ?.toLowerCase();
    if (!refine && (task || metric)) {
      const totals: Record<string, number | undefined> = {
        "overdue tasks": counts?.overdueTasks,
        "new enquiries": counts?.newEnquiries,
        "unresolved court dates": counts?.unresolvedCourtDates,
        "overdue invoices": counts?.canViewBilling ? counts.overdueInvoices : undefined,
      };
      const value = metric ? totals[metric] : undefined;
      const answer = task
        ? task.length > 200
          ? "Shorten the task title to 200 characters."
          : "Review the title, matter and deadline in Quick add. Nothing has been saved."
        : value === undefined
          ? "This total is unavailable in your dashboard."
          : "Your dashboard shows " + value + " for “" + metric + "”.";
      setTurns((old) => [
        ...old.slice(-5),
        {
          question: prompt,
          answer,
          ...(task && task.length <= 200 ? { task } : {}),
          records: [],
          evidence: [],
          failures: [],
          indexed: false,
        },
      ]);
      setQuestion("");
      setExpired(false);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setPending(prompt);
    setExpired(false);
    const include = legal && indexed;
    const args = { data: { firmId, question: prompt }, signal: controller.signal };
    const [a, b] = await Promise.allSettled([
      Promise.resolve().then(() => discover(args)),
      include ? Promise.resolve().then(() => evidence(args)) : Promise.resolve([]),
    ]);
    if (controller.signal.aborted) return;
    request.current = null;
    const failures: string[] = [];
    if (a.status === "rejected") failures.push("Record search");
    if (b.status === "rejected") failures.push("Document search");
    const records = a.status === "fulfilled" ? a.value : [];
    const excerpts = b.status === "fulfilled" ? b.value : [];
    setTurns((old) => [
      ...old.slice(-5),
      { question: prompt, records, evidence: excerpts, failures, indexed: include },
    ]);
    setPending("");
    setQuestion("");
    setRefine("");
    requestAnimationFrame(() => input.current?.focus());
  }
  if (matter)
    return (
      <div className="space-y-4">
        <Button variant="outline" onClick={() => setMatter(undefined)}>
          Back to firm search
        </Button>
        <h3 className="font-semibold">Matter AI · {matter.name}</h3>
        <p className="text-xs text-muted-foreground">
          Questions here are saved to this matter. Firm search results stay separate.
        </p>
        <Suspense fallback={<p role="status">Opening matter…</p>}>
          <Matter firmId={firmId} matterId={matter.id} initialQuestion={matter.prompt} />
        </Suspense>
      </div>
    );
  return (
    <div className="flex min-w-0 flex-col gap-3 text-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          Private search · Clears on close, tab switch or after two minutes of inactivity
        </span>
        <Button size="sm" variant="outline" onClick={clear}>
          New chat
        </Button>
      </div>
      <div
        ref={log}
        role="log"
        aria-label="Firm conversation"
        className="max-h-[46dvh] space-y-5 overflow-y-auto overscroll-contain p-1"
      >
        {!turns.length && !pending && (
          <div className="rounded-2xl bg-gradient-to-br from-primary/10 to-muted/30 p-5">
            <Sparkles className="mb-3 text-primary" />
            <h3 className="text-xl font-semibold">What are you looking for?</h3>
            <p className="my-2">
              Search authorised records by name, event or situation.{" "}
              {legal ? "Select one matter to ask AI for an evidence-based answer." : ""}
            </p>
            {expired && <p role="status">Search cleared for privacy.</p>}
            {counts && (
              <div className="my-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ["Overdue tasks", counts.overdueTasks],
                  ["New enquiries", counts.newEnquiries],
                  ["Court outcomes due", counts.unresolvedCourtDates],
                  ...(counts.canViewBilling ? [["Overdue invoices", counts.overdueInvoices]] : []),
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-card p-3">
                    <strong className="block text-lg">{value}</strong>
                    <span className="text-xs">{label}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {[
                "How many overdue tasks?",
                "Create a task to ",
                "Find a hearing for ",
                "Show emails about ",
                "Find an invoice for ",
                ...(legal ? ["Find evidence about "] : []),
              ].map((example) => (
                <button
                  key={example}
                  className="rounded-full border bg-card px-3 py-2 text-xs hover:border-primary"
                  onClick={() => {
                    setQuestion(example);
                    input.current?.focus();
                  }}
                >
                  {example}…
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((turn, i) => (
          <article key={i + turn.question} className="space-y-3 [overflow-wrap:anywhere]">
            <p className="ml-auto w-fit max-w-[90%] rounded-2xl bg-primary px-4 py-2 text-primary-foreground">
              {turn.question}
            </p>
            {turn.failures.map((f) => (
              <p key={f} role="alert">
                {f} unavailable. Check access or retry.
              </p>
            ))}
            {turn.answer && <p>{turn.answer}</p>}
            {turn.task && <Button onClick={() => reviewTask(turn.task!)}>Review task</Button>}
            {!turn.answer && (
              <p className="font-medium">
                {turn.records.length} record matches
                {turn.indexed ? " · " + turn.evidence.length + " excerpts" : ""}
              </p>
            )}
            {!turn.answer && !turn.records.length && !turn.evidence.length && (
              <p>
                Try a name, reference or different wording. A missing match does not establish that
                a record is absent.
              </p>
            )}
            {turn.records.length + turn.evidence.length > 1 && (
              <div className="flex flex-wrap gap-2" aria-label="Filter matches">
                {[
                  "",
                  ...(turn.evidence.length ? ["excerpts"] : []),
                  ...new Set(turn.records.map((row) => row.kind)),
                ].map((key) => (
                  <button
                    type="button"
                    key={key}
                    className="rounded-full border px-3 py-1 text-xs aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    aria-pressed={(turn.filter ?? "") === key}
                    onClick={() =>
                      setTurns((old) =>
                        old.map((item, index) => (index === i ? { ...item, filter: key } : item)),
                      )
                    }
                  >
                    {key === "excerpts" ? "Document text" : key || "All matches"}
                    {key
                      ? " · " +
                        (key === "excerpts"
                          ? turn.evidence.length
                          : turn.records.filter((row) => row.kind === key).length)
                      : ""}
                  </button>
                ))}
              </div>
            )}
            {(!turn.filter || turn.filter === "excerpts") &&
              turn.evidence.map((hit) => (
                <div
                  key={hit.version + "/" + hit.ordinal}
                  className="space-y-2 rounded-xl border p-3"
                >
                  <strong>
                    {hit.name} · v{hit.version_number} ·{" "}
                    {hit.page_number ? "Page " + hit.page_number : "Excerpt " + hit.ordinal}
                  </strong>
                  <p className="text-xs">
                    {hit.matter}
                    {hit.is_ocr ? " · OCR, verify original" : ""}{" "}
                    {evidenceCue(turn.question, hit.body)}
                  </p>
                  <blockquote className="border-l-2 border-primary pl-3">{hit.body}</blockquote>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        open({
                          id: hit.id,
                          title: hit.name,
                          kind: "Document",
                          destination: "documents",
                        })
                      }
                    >
                      Open document
                    </Button>
                    <Button
                      size="sm"
                      onClick={() =>
                        setMatter({ id: hit.matter_id, name: hit.matter, prompt: turn.question })
                      }
                    >
                      Ask Matter AI
                    </Button>
                  </div>
                </div>
              ))}
            {turn.records
              .filter((row) => !turn.filter || turn.filter === row.kind)
              .map((row) => {
                const target = discoveryRequest(row);
                return (
                  <div
                    key={row.kind + row.record}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"
                  >
                    <button
                      className="min-w-0 flex-1 text-left hover:underline"
                      onClick={() => open(target)}
                    >
                      <span className="block text-xs text-muted-foreground">
                        {row.kind} · {row.matter}
                      </span>
                      {row.title}
                    </button>
                    {legal && target.destination === "matters" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setMatter({
                            id: target.id,
                            name: row.matter || row.title,
                            prompt: turn.question,
                          })
                        }
                      >
                        Ask Matter AI
                      </Button>
                    )}
                  </div>
                );
              })}
            <div className="flex flex-wrap gap-2">
              {!turn.answer && turn.question.length < 495 && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!pending}
                  onClick={() => {
                    setRefine(turn.question);
                    setIndexed(turn.indexed);
                    input.current?.focus();
                  }}
                >
                  Refine search
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                disabled={!!pending}
                onClick={() => {
                  setQuestion(turn.question);
                  setRefine("");
                  setIndexed(turn.indexed);
                  input.current?.focus();
                }}
              >
                Edit question
              </Button>
            </div>
          </article>
        ))}
        {pending && <p role="status">Searching for “{pending}”…</p>}
      </div>
      <form
        className="rounded-2xl border bg-card p-3 shadow-sm focus-within:ring-1 focus-within:ring-primary"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {refine && (
          <button
            type="button"
            disabled={!!pending}
            className="mb-2 max-w-full truncate rounded-lg bg-muted p-2 text-xs"
            onClick={() => setRefine("")}
          >
            Remove context × {refine}
          </button>
        )}
        <textarea
          ref={input}
          aria-label="Ask LegalOS"
          disabled={!!pending}
          className="block w-full resize-none bg-transparent outline-none"
          maxLength={500}
          placeholder={refine ? "Add a name, date or detail…" : "Describe a record or incident…"}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {legal && (
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={indexed}
                disabled={!!pending}
                onChange={(e) => setIndexed(e.target.checked)}
              />
              Include indexed document text
            </label>
          )}
          <small>{prompt.length}/500</small>
          {pending ? (
            <Button type="button" onClick={cancel}>
              Stop
            </Button>
          ) : (
            <Button disabled={!question.trim() || prompt.length < 2 || prompt.length > 500}>
              <ArrowUp size={15} />
              Search
            </Button>
          )}
        </div>
      </form>
      <p className="text-xs text-muted-foreground">
        Ranked matches only · Up to 30 records and 12 excerpts. Firm search cannot modify records.
      </p>
    </div>
  );
}
