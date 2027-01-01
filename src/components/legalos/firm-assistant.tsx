import { dailyChoices, type DailyScope } from "@/lib/legalos/ai/daily";
import { DayBrief } from "./day-brief";
import { EvidenceReview } from "./firm-review";
import { workloadIntent, type Queue, type Workload } from "@/lib/legalos/ai/workload";
import { evidenceCue } from "@/lib/legalos/ai/firm-evidence";
import { useCallback, lazy, Suspense, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowUp,
  Sparkles,
  ArrowUpRight,
  CalendarClock,
  Files,
  ListChecks,
  Mail,
  Search,
  History,
  SquarePen,
} from "lucide-react";
import {
  listAttention,
  discoverWorkspace,
  searchFirmEvidence,
} from "@/lib/legalos/ai/search.functions";
import { discoveryRequest, type Hit } from "@/lib/legalos/ai/discovery";
import { Button } from "@/components/ui/button";
import type { GlobalSearchRequest } from "./global-search-context";

const DailyReview = lazy(() => import("./daily-review"));
const Plan = lazy(() => import("./action-plan"));
const AskHistory = lazy(async () => ({ default: (await import("./ask-history")).AskHistory }));
const Matter = lazy(async () => ({ default: (await import("./matter-search")).MatterSearch }));
type Evidence = Awaited<ReturnType<typeof searchFirmEvidence>>;
type Turn = {
  queue?: Queue;
  question: string;
  filter?: string;
  scope?: string;
  answer?: string;
  task?: string;
  records: Hit[];
  evidence: Evidence;
  failures: string[];
  indexed: boolean;
};
export default function FirmAssistant({
  page = false,
  firmId,
  legal,
  open,
  zone = "Australia/Sydney",
  updated = Date.now(),
  counts,
  dailyScope,
  reviewTask,
}: {
  page?: boolean;
  firmId: string;
  legal: boolean;
  open: (request: GlobalSearchRequest) => void;
  zone?: string;
  updated?: number;
  dailyScope?: DailyScope | undefined;
  counts?: Workload | undefined;
  reviewTask: (title: string) => void;
}) {
  const attention = useServerFn(listAttention);
  const discover = useServerFn(discoverWorkspace);
  const evidence = useServerFn(searchFirmEvidence);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState("");
  const [indexed, setIndexed] = useState(false);
  const [refine, setRefine] = useState("");
  const [history, setHistory] = useState(false);
  const [daily, selectDaily] = useState("");
  const [plan, setPlan] = useState<{
    id: string;
    name: string;
    prompt: string;
    steps?: string[] | undefined;
  }>();
  const [matter, setMatter] = useState<{
    id: string;
    name: string;
    prompt: string;
    thread?: string;
  }>();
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
    selectDaily("");
    setHistory(false);
    setPlan(undefined);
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
    if (!daily && !turns.length && !pending && !matter && !question && !history) return;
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
  }, [turns, pending, daily, plan, matter, question, history, clear]);
  useEffect(() => {
    const area = log.current;
    const latest = area?.lastElementChild;
    if (area && latest)
      area.scrollTop += latest.getBoundingClientRect().top - area.getBoundingClientRect().top;
  }, [turns, pending]);
  const prompt = [refine, question.trim()].filter(Boolean).join(" ");
  async function send(promptOverride?: string) {
    const prompt = promptOverride ?? [refine, question.trim()].filter(Boolean).join(" ");
    if (
      request.current ||
      (!promptOverride && !question.trim()) ||
      prompt.length < 2 ||
      prompt.length > 500
    )
      return;
    const previous = turns.at(-1);
    if (
      legal &&
      !refine &&
      /^(?:please )?(?:(?:make|draft|create|prepare|suggest|build) (?:me )?(?:an? )?)?(?:action plan|checklist|next steps|plan actions)(?: for (?:this|that)(?: matter)?)?[?.!]*$/i.test(
        prompt,
      )
    ) {
      const choices = new Map<string, string>();
      for (const row of previous?.records ?? []) {
        const target = discoveryRequest(row);
        if (target.destination === "matters" && (!previous?.scope || previous.scope === target.id))
          choices.set(target.id, row.matter || row.title);
      }
      for (const hit of previous?.evidence ?? []) {
        if (!previous?.scope || previous.scope === hit.matter_id)
          choices.set(hit.matter_id, hit.matter);
      }
      if (choices.size === 1) {
        const [id, name] = [...choices][0]!;
        setPlan({ id, name, prompt: previous!.question });
        setQuestion("");
      } else {
        setTurns((old) => [
          ...old.slice(-5),
          {
            question: prompt,
            answer: choices.size
              ? "Several matters match. Choose Plan actions beside the intended result above."
              : "Find a matter first, then choose Plan actions beside its name.",
            records: [],
            evidence: [],
            failures: [],
            indexed: false,
          },
        ]);
        setQuestion("");
      }
      return;
    }
    const task = /^(?:please )?(?:create|add|draft) (?:a )?task(?: to|:)?\s+(.+)$/i
      .exec(prompt)?.[1]
      ?.trim();
    const intent = refine ? undefined : workloadIntent(prompt, counts, turns.at(-1)?.queue);
    if (!refine && (task || intent?.answer)) {
      const answer = task
        ? task.length > 200
          ? "Shorten the task title to 200 characters."
          : "Review the title, matter and deadline in Quick add. Nothing has been saved."
        : (intent?.answer ?? "Dashboard unavailable.");
      setTurns((old) => [
        ...old.slice(-5),
        {
          question: prompt,
          answer,
          ...(intent?.queue ? { queue: intent.queue } : {}),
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
    const queue = intent?.list ? intent.queue : undefined;
    const include = !queue && legal && indexed;
    const args = { data: { firmId, question: prompt }, signal: controller.signal };
    const [a, b] = await Promise.allSettled([
      Promise.resolve().then(async (): Promise<Hit[]> =>
        queue ? attention({ data: { firmId, queue }, signal: controller.signal }) : discover(args),
      ),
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
      {
        question: prompt,
        records,
        evidence: excerpts,
        failures,
        indexed: include,
        ...(queue ? { queue } : {}),
      },
    ]);
    setPending("");
    setQuestion("");
    setRefine("");
    requestAnimationFrame(() => input.current?.focus());
  }
  if (daily && legal)
    return (
      <Suspense fallback={<p>Opening briefing…</p>}>
        <DailyReview
          key={daily + zone}
          firmId={firmId}
          matterId={daily}
          zone={zone}
          back={() => selectDaily("")}
          open={open}
          plan={(name, steps) => {
            setPlan({ id: daily, name, steps, prompt: "review evidence" });
            selectDaily("");
          }}
        />
      </Suspense>
    );
  if (plan && legal)
    return (
      <Suspense fallback={<p>Opening plan…</p>}>
        <Plan
          key={plan.id + zone}
          firmId={firmId}
          matterId={plan.id}
          name={plan.name}
          prompt={plan.prompt}
          suggested={plan.steps}
          zone={zone}
          back={() => setPlan(undefined)}
        />
      </Suspense>
    );
  if (history)
    return (
      <Suspense fallback={<p role="status">Opening history…</p>}>
        <AskHistory
          firmId={firmId}
          questions={turns.map((turn) => turn.question)}
          back={() => setHistory(false)}
          resume={(item) => {
            if (!item.matter || !legal) return;
            setHistory(false);
            setMatter({
              id: item.matter,
              name: "Private conversation",
              prompt: "",
              thread: item.id,
            });
          }}
          restore={(prompts) => {
            if (
              (turns.length || question) &&
              !window.confirm("Replace this session with saved questions?")
            )
              return;
            clear();
            let queue: Queue | undefined;
            setTurns(
              prompts.map((q) => {
                queue = workloadIntent(q, counts, queue)?.queue;
                return {
                  ...(queue ? { queue } : {}),
                  question: q,
                  answer: "Saved question · Edit and run again for current results.",
                  failures: [],
                  records: [],
                  evidence: [],
                  indexed: false,
                };
              }),
            );
            setQuestion(prompts.at(-1) ?? "");
            requestAnimationFrame(() => input.current?.focus());
          }}
        />
      </Suspense>
    );
  if (matter)
    return (
      <div className="ask-matter space-y-4">
        <Button variant="outline" onClick={() => setMatter(undefined)}>
          Back to firm search
        </Button>
        <h3 className="font-semibold">Matter AI · {matter.name}</h3>
        <p className="text-xs text-muted-foreground">
          Questions here are saved to this matter. Firm search results stay separate.
        </p>
        <Suspense fallback={<p role="status">Opening matter…</p>}>
          <Matter
            firmId={firmId}
            matterId={matter.id}
            initialQuestion={matter.prompt}
            initialThread={matter.thread}
          />
        </Suspense>
      </div>
    );
  const welcome = page && !turns.length && !pending;
  const matters = welcome && legal && dailyScope ? dailyChoices(dailyScope) : [];
  return (
    <div className={welcome ? "ask-body ask-start text-sm" : "ask-body text-sm"}>
      <div className="ask-tools">
        <button
          type="button"
          className="mr-auto"
          disabled={!!pending}
          onClick={() => setHistory(true)}
        >
          <History size={15} />
          History
        </button>
        {turns.length > 0 && (
          <select
            aria-label="Jump to question"
            value=""
            onChange={(e) => {
              const article = log.current?.querySelectorAll("article")[Number(e.target.value)];
              article?.scrollIntoView?.({ block: "start" });
              article?.focus({ preventScroll: true });
            }}
          >
            <option value="" disabled>
              Recent questions ({turns.length})
            </option>
            {turns.map((turn, i) => (
              <option key={i} value={i}>
                {i + 1}. {turn.question.slice(0, 60)}
              </option>
            ))}
          </select>
        )}
        {(!welcome || question.trim()) && (
          <button
            type="button"
            onClick={() => {
              if (
                question.trim() &&
                !window.confirm("Discard your unsent question and start a new chat?")
              ) {
                input.current?.focus();
                return;
              }
              clear();
              input.current?.focus();
            }}
          >
            <SquarePen size={15} />
            New chat
          </button>
        )}
      </div>
      <div ref={log} role="log" aria-label="Firm conversation" className="ask-log space-y-5">
        {welcome && (
          <div className="ask-welcome">
            <h2>How can I help?</h2>
            {expired && <p role="status">Search cleared for privacy.</p>}
          </div>
        )}
        {!page && !turns.length && !pending && (
          <div className="ask-welcome">
            <div className="ask-orbit">
              <Sparkles size={26} />
            </div>
            <h2>How can I help today?</h2>
            <p>
              Find records across your firm
              {legal
                ? ", then explore the evidence with Matter AI."
                : " or prepare a task for review."}
            </p>
            {expired && <p role="status">Search cleared for privacy.</p>}
            {counts && (
              <DayBrief
                counts={counts}
                zone={zone}
                updated={updated}
                show={(queue) => {
                  if (!question.trim() || window.confirm("Replace your draft with this queue?"))
                    void send("Show " + queue);
                }}
              />
            )}
            {legal && dailyScope && dailyChoices(dailyScope).length > 0 && (
              <details className="w-full text-left rounded-xl border p-3 text-sm">
                <summary className="cursor-pointer font-semibold">
                  Review evidence by matter
                </summary>
                <p className="my-2">From the current dashboard. Search Ask for other matters.</p>
                {dailyChoices(dailyScope).map((m) => (
                  <button
                    className="block w-full text-left border-t py-2 [overflow-wrap:anywhere]"
                    key={m.id}
                    onClick={() => selectDaily(m.id)}
                  >
                    {m.name}
                    <span className="block text-xs">{m.reasons}</span>
                  </button>
                ))}
              </details>
            )}
            <div className="ask-suggestions">
              {[
                {
                  icon: Search,
                  title: "Find a record",
                  example: "Find a hearing for ",
                  hint: "Search by client, date or event",
                },
                ...(legal
                  ? [
                      {
                        icon: Files,
                        title: "Explore evidence",
                        example: "Find evidence about ",
                        hint: "Look inside indexed documents",
                      },
                    ]
                  : [
                      {
                        icon: Mail,
                        title: "Find correspondence",
                        example: "Find emails about ",
                        hint: "Look through recorded communications",
                      },
                    ]),
                {
                  icon: ListChecks,
                  title: "Plan a task",
                  example: "Create a task to ",
                  hint: "Prepare an editable task for review",
                },
                {
                  icon: CalendarClock,
                  title: "Check workload",
                  example: "What needs attention today?",
                  hint: "Review deadlines and follow-ups",
                },
              ].map(({ icon: Icon, title, example, hint }) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => {
                    setIndexed(title === "Explore evidence");
                    setQuestion(example);
                    input.current?.focus();
                  }}
                >
                  <Icon size={18} />
                  <span>
                    <b>{title}</b>
                    <small>{hint}</small>
                  </span>
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((turn, i) => (
          <article
            tabIndex={-1}
            key={i + turn.question}
            className="space-y-3 [overflow-wrap:anywhere]"
          >
            <p className="ml-auto w-fit max-w-[90%] rounded-2xl bg-primary px-4 py-2 text-primary-foreground">
              {turn.question}
            </p>
            {turn.records.length === 30 && (
              <small>Top 30 records shown. Refine the search for closer matches.</small>
            )}
            {turn.evidence.length === 12 && (
              <small>Top 12 excerpts shown. Check original documents for context.</small>
            )}
            {turn.failures.map((f) => (
              <p key={f} role="alert">
                {f} unavailable. Check access or retry.
              </p>
            ))}
            {turn.answer && <p className="whitespace-pre-line leading-7">{turn.answer}</p>}
            {turn.answer && turn.queue && (
              <button
                className="rounded-xl border px-3 py-2 text-sm"
                disabled={!!pending}
                onClick={() => {
                  setRefine("");
                  setIndexed(false);
                  setQuestion("Show " + turn.queue);
                  input.current?.focus();
                }}
              >
                List {turn.queue} ↗
              </button>
            )}
            {!turn.answer && turn.queue && (
              <p className="text-xs text-muted-foreground">
                Current {turn.queue} · Up to 30 visible records
              </p>
            )}
            {turn.task && <Button onClick={() => reviewTask(turn.task!)}>Review task</Button>}
            {!turn.answer && (
              <p className="font-medium">
                {turn.records.length} record matches
                {turn.indexed ? " · " + turn.evidence.length + " excerpts" : ""}
              </p>
            )}
            {!turn.answer && !turn.queue && !turn.records.length && !turn.evidence.length && (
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
            {(!turn.filter || turn.filter === "excerpts") && (
              <EvidenceReview
                firmId={firmId}
                hits={turn.evidence}
                question={turn.question}
                scope={turn.scope}
                select={(scope) =>
                  setTurns((old) =>
                    old.map((row, index) => (index === i ? { ...row, scope } : row)),
                  )
                }
                review={reviewTask}
              />
            )}
            {(!turn.filter || turn.filter === "excerpts") &&
              turn.evidence.map(
                (hit, index) =>
                  (!turn.scope || turn.scope === hit.matter_id) && (
                    <div
                      key={hit.version + "/" + hit.ordinal}
                      data-excerpt={index}
                      tabIndex={-1}
                      className="space-y-2 rounded-xl border p-3"
                    >
                      <strong>
                        S{index + 1} · {hit.name} · v{hit.version_number} ·{" "}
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
                            setMatter({
                              id: hit.matter_id,
                              name: hit.matter,
                              prompt: turn.question,
                            })
                          }
                        >
                          Ask Matter AI
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setPlan({ id: hit.matter_id, name: hit.matter, prompt: turn.question })
                          }
                        >
                          Plan actions
                        </Button>
                      </div>
                    </div>
                  ),
              )}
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
                        {row.kind}
                        {row.matter ? " · " + row.matter : ""}
                      </span>
                      {row.title}
                    </button>
                    {legal && target.destination === "matters" && (
                      <Button size="sm" variant="outline" onClick={() => selectDaily(target.id)}>
                        Daily brief
                      </Button>
                    )}
                    {legal && target.destination === "matters" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setPlan({
                            id: target.id,
                            name: row.matter || row.title,
                            prompt: turn.question,
                          })
                        }
                      >
                        Plan actions
                      </Button>
                    )}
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
              {!turn.answer && !turn.queue && turn.question.length < 495 && (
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
        className="ask-composer"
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
          placeholder={
            refine
              ? "Add a name, date or detail…"
              : welcome
                ? "Ask LegalOS…"
                : "Ask about a record, describe an incident or create a task…"
          }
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
          {legal && welcome && (
            <select
              aria-label="Search scope or open Matter AI"
              className="min-w-0 max-w-[60%] truncate rounded-full bg-muted px-3 py-2 text-xs"
              value={indexed ? "documents" : "records"}
              onChange={(event) => {
                const value = event.target.value;
                const match = matters.find((m) => m.id === value);
                if (match) setMatter({ id: match.id, name: match.name, prompt: question });
                else setIndexed(value === "documents");
              }}
            >
              <option value="records">Firm records</option>
              <option value="documents">Records + documents</option>
              {matters.length > 0 && (
                <optgroup label="Open Matter AI · dashboard matters">
                  {matters.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          )}
          {legal && !welcome && (
            <label className="ask-evidence">
              <input
                type="checkbox"
                checked={indexed}
                disabled={!!pending}
                onChange={(e) => setIndexed(e.target.checked)}
              />
              Search inside documents
            </label>
          )}
          <small className="ml-auto" hidden={welcome && prompt.length < 450} role="status">
            {prompt.length > 500 ? "Shorten by " + (prompt.length - 500) : prompt.length + "/500"}
          </small>
          {pending ? (
            <Button type="button" onClick={cancel}>
              Stop
            </Button>
          ) : (
            <Button
              className={welcome ? "ml-auto rounded-full" : ""}
              disabled={!question.trim() || prompt.length < 2 || prompt.length > 500}
            >
              <ArrowUp size={15} />
              {welcome ? (
                <span className="sr-only">Send question</span>
              ) : /^(?:please )?(?:create|add|draft) (?:a )?task\b/i.test(question) ? (
                "Prepare"
              ) : /^(?:how many |count )/i.test(question) ? (
                "Ask"
              ) : (
                "Search"
              )}
            </Button>
          )}
        </div>
      </form>
      <p className="ask-disclosure">
        Save questions in History. Unsaved chats clear on close, tab switch or 2 minutes idle.
        Verify matches before relying on them.
      </p>
    </div>
  );
}
