import {evidenceCue} from "@/lib/legalos/ai/firm-evidence";
import { BundleReader } from "./bundle-reader";
import { EvidenceTimeline } from "./evidence-timeline";
import { EvidenceGraph } from "./evidence-graph";
import { MatterIntelligence } from "./matter-intelligence";
import { useState, useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { loadMatterWorkspace, searchMatter } from "@/lib/legalos/ai/search.functions";
import { createFirmDocumentVersionDownloadUrl } from "@/lib/legalos/firm.functions";

function downloadReport(report: string, name: string) {
  const url = URL.createObjectURL(new Blob([report], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.download = name;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type MatterSearchProps = { firmId:string; matterId:string; initialThread?:string|undefined; initialQuestion?:string };
export function MatterSearch({ firmId, matterId, initialThread, initialQuestion="" }: MatterSearchProps) {
  return <MatterSearchSession key={firmId + "/" + matterId + "/" + (initialThread??"")} firmId={firmId} matterId={matterId} initialThread={initialThread} initialQuestion={initialQuestion} />;
}

function MatterSearchSession({ firmId, matterId, initialThread, initialQuestion="" }: MatterSearchProps) {
  const search = useServerFn(searchMatter);
  const download = useServerFn(createFirmDocumentVersionDownloadUrl);
  const [question, setQuestion] = useState(initialQuestion);
  const [result, setResult] = useState<Awaited<ReturnType<typeof search>>>();
  const load = useServerFn(loadMatterWorkspace);
  type Workspace = Awaited<ReturnType<typeof load>>;
  type Turn = Workspace["rows"][number];
  const [saved, setSaved] = useState<Turn[]>([]);
  const [snapshot, setSnapshot] = useState<Workspace>();
  const [thread, setThread] = useState(() => crypto.randomUUID() as string);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const resume = useRef(initialThread??"");
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    const controller = new AbortController();
    loader
      .current({ data: { firmId, matterId,...(resume.current && resume.current===initialThread?{threadId:resume.current}:{}) }, signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (resume.current) {
          const rows = data.rows.filter((r) => r.thread === resume.current).reverse();
          if (rows.length) {
            setThread(resume.current);
            setHistory(rows);
            input.current?.focus();
          } else setError("This conversation is no longer available.");
          resume.current = "";
        }
        setSnapshot(data);
        setSaved(data.rows);
        setLoadError(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          resume.current = "";
          setLoadError(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [firmId, matterId, initialThread, refresh]);
  const [history, setHistory] = useState<Turn[]>([]);
  const [current, setCurrent] = useState<Turn>();
  const input = useRef<HTMLInputElement>(null);
  const [composing, setComposing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function run(generate = false, assessment = false) {
    const prompt = question.trim();
    if (!prompt || request.current || (generate && !result?.enabled)) return;
    const previous = (
      current && current.question !== prompt ? [...history, current] : history
    ).slice(-3);
    const turnId = generate && current ? current.id : crypto.randomUUID();
    const controller = new AbortController();
    request.current = controller;
    setComposing(false);
    setBusy(true);
    setError("");
    if (!generate) setResult(undefined);
    try {
      const response = await search({
        data: {
          firmId,
          matterId,
          threadId: thread,
          turnId,
          prompt,
          generate,
          ...(assessment ? { assessment: true } : {}),

          ...(generate ? { reviewed: result?.evidenceId } : {}),
        },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const versions = new Set(response.passages.map((p) => p.source.documentVersionId));
      // Do not keep displaying an old answer if its evidence is no longer in scope.
      setHistory(
        previous.map((turn) =>
          turn.sources.length && turn.sources.every((s) => versions.has(s.version))
            ? turn
            : { ...turn, answer: null, sources: [] },
        ),
      );
      const turn: Turn = {
        thread,
        id: turnId,
        at: new Date().toISOString(),
        question: prompt,
        answer: response.answer,
        sources: response.passages.flatMap(({ source }) =>
          source.documentVersionId && response.cited?.includes(source.sourceId)
            ? [
                {
                  version: source.documentVersionId,
                  label: [source.sourceId, source.documentName, source.heading]
                    .filter(Boolean)
                    .join(" · "),
                },
              ]
            : [],
        ),
      };
      setCurrent(turn);
      setSaved((rows) => [turn, ...rows.filter((row) => row.id !== turnId)].slice(0, 100));
      setResult(response);
    } catch {
      if (controller.signal.aborted) return;
      setSnapshot(undefined);
      setSaved([]);
      setLoadError(true);
      setThread(crypto.randomUUID());
      setHistory([]);
      setCurrent(undefined);
      setResult(undefined);
      setError(
        assessment
          ? "Assessment unavailable. Two distinct cited documents are required. Search again and check your access and sources."
          : generate
            ? "Answer unavailable. Search again and review the current sources before retrying."
            : "Search unavailable. Check your matter access and test workspace configuration.",
      );
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  function clearChat() {
    setThread(crypto.randomUUID());
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setQuestion("");
    setComposing(false);
    setHistory([]);
    setCurrent(undefined);
    setResult(undefined);
    setError("");
  }
  function followUp() {
    setComposing(true);
    setQuestion("");
    setResult(undefined);
    setError("");
    input.current?.focus();
  }
  async function open(versionId: string) {
    setError("");
    try {
      const { signedUrl } = await download({ data: { firmId, versionId } });
      const a = document.createElement("a");
      a.href = signedUrl;
      a.rel = "noreferrer";
      a.click();
    } catch {
      setError("The cited version is unavailable. Check access and search again.");
    }
  }
  return (
    <section className="profile-section matter-research space-y-4">
      <h2>Matter AI · Test workspace</h2>
      <p>
        Use synthetic files only. Follow-ups use up to three earlier questions and search current
        sources again. Searches and answers save privately to this matter. Only questions carry
        forward.
      </p>
      {loading && <p role="status">Loading private conversations and briefing…</p>}
      {loadError && (
        <p role="alert">Saved conversations and briefing unavailable. Check access and refresh.</p>
      )}
      {snapshot && (
        <>
          <BundleReader />
          <EvidenceGraph firmId={firmId} matterId={matterId} open={open} key={"graph" + refresh} />
          <MatterIntelligence
            prepare={
              busy
                ? undefined
                : (q) => {
                    if (
                      question.trim() &&
                      !result &&
                      !window.confirm("Replace the current unsent question?")
                    )
                      return;
                    followUp();
                    setQuestion(q);
                    input.current?.scrollIntoView?.({ block: "center" });
                  }
            }
            key={refresh}
            firmId={firmId}
            matterId={matterId}
            open={open}
          />
        </>
      )}
      {snapshot && (
        <div className="space-y-2 rounded-lg border p-4 break-words">
          <h3 className="font-semibold">Matter summary</h3>
          <p className="whitespace-pre-wrap">{snapshot.brief.summary}</p>
          <p className="text-xs">{snapshot.brief.stamp}</p>
          <details>
            <summary>Briefing report</summary>
            <pre className="whitespace-pre-wrap font-sans text-sm my-3">
              {snapshot.brief.report}
            </pre>
            <Button
              size="sm"
              variant="outline"
              onClick={() => downloadReport(snapshot.brief.report, "matter-briefing.txt")}
            >
              Download briefing
            </Button>
          </details>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-2">
        {saved.length > 0 && (
          <label className="min-w-0 flex-auto">
            Private conversations
            <select
              className="select-field w-full max-w-full"
              value={saved.some((r) => r.thread === thread) ? thread : ""}
              disabled={busy || loading}
              onChange={(e) => {
                const id = e.target.value;
                clearChat();
                if (id) {
                  resume.current = id;
                  setSaved([]);
                  setSnapshot(undefined);
                  setLoading(true);
                  setRefresh((n) => n + 1);
                }
              }}
            >
              <option value="">Start a new conversation</option>
              {saved
                .filter((r, i) => saved.findIndex((a) => a.thread === r.thread) === i)
                .map((r) => (
                  <option key={r.thread} value={r.thread}>
                    {new Date(r.at).toLocaleDateString("en-AU")} · {r.question.slice(0, 60)}
                  </option>
                ))}
            </select>
          </label>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={loading || busy}
          onClick={() => {
            clearChat();
            setSnapshot(undefined);
            setSaved([]);
            setLoading(true);
            setRefresh((n) => n + 1);
          }}
        >
          Refresh records
        </Button>
      </div>
      <p className="text-xs">
        Latest 100 accessible turns. Saved answers are historical drafts. Check current sources
        before relying on them.
      </p>
      {(current || history.length > 0 || busy) && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={clearChat}>
            {busy ? "Stop and clear" : "New conversation"}
          </Button>
          {current && result && !busy && (
            <Button size="sm" onClick={followUp}>
              Ask a follow-up
            </Button>
          )}
        </div>
      )}
      {history.map((turn, i) => (
        <article key={i} className="rounded-lg border p-3 space-y-2 break-words">
          <strong>{turn.question}</strong>
          {turn.answer && (
            <>
              <p className="whitespace-pre-wrap">{turn.answer}</p>
              {turn.sources.map((source) => (
                <button
                  type="button"
                  className="text-link block text-left"
                  key={source.label}
                  onClick={() => open(source.version)}
                >
                  {source.label}
                </button>
              ))}
            </>
          )}
        </article>
      ))}
      {!result && current && (
        <article className="rounded-lg border p-3 space-y-2">
          <strong>Following up on “{current.question}”</strong>
          {composing && current.answer && <p className="whitespace-pre-wrap">{current.answer}</p>}
        </article>
      )}
      <details>
        <summary>Search coverage and file limits</summary>
        <p>
          Hosted search combines up to four searches and returns up to 12 excerpts. Ask about up to
          four physical pages, for example “Compare pages 1, 4000 and 8000”. Page numbers apply
          across accessible PDFs in this matter. Hosted PDF indexing accepts up to 24 MiB, 8,000
          pages and 64,000 excerpts, including scanned pages. On-demand search covers up to 12
          recently updated, non-archived files. Supports verified digital PDF (up to 50 pages), TXT,
          CSV and DOCX body text up to 1 MiB each and 3 MiB total.
        </p>
      </details>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <label className="min-w-0 flex-1">
          Question or keywords
          <input
            ref={input}
            className="field"
            required
            maxLength={500}
            disabled={busy}
            placeholder="When was the interview?"
            value={question}
            onChange={(e) => {
              setQuestion(e.target.value);
              setResult(undefined);
              setError("");
            }}
          />
        </label>
        <Button disabled={loading || busy || !question.trim()}>
          {busy ? "Working…" : "Search documents"}
        </Button>
      </form>
      {busy && (
        <p role="status">
          {result ? "Checking access and generating a cited answer…" : "Finding current evidence…"}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          {result.coverage && (
            <p>
              Hosted index · {result.coverage.ready} of {result.coverage.total} records ready ·{" "}
              {result.coverage.pending} processing · {result.coverage.failed} failed or unsupported
              {!!result.coverage.pages && (
                <span className="block">
                  PDF batches · {result.coverage.processed} of {result.coverage.pages} pages
                  processed · {result.coverage.gaps} unreadable or blank. Only completed files are
                  searchable.
                </span>
              )}
              {result.coverage.missing?.map((file, i) => (
                <span key={i} className="block break-words">
                  {file.name} · Check original pages {file.pages.join(", ")}
                  {file.count > 20 ? " and " + (file.count - 20) + " more" : ""}
                </span>
              ))}
            </p>
          )}
          {result.local && (
            <p>
              Local semantic search · {result.indexed} passages indexed · {result.hits} reused. OCR
              covers up to four scanned pages or images. Verify recognised text against the
              original. {result.partial && "Some passages or pages were skipped."}
            </p>
          )}
          {result.searchPlan && (
            <div className="rounded-lg border p-3 space-y-1 text-sm">
              <strong>
                {result.searchPlan.passes} {result.searchPlan.passes === 1 ? "search" : "searches"}{" "}
                · {result.passages.length} {result.passages.length === 1 ? "excerpt" : "excerpts"}
              </strong>
              <p>Selected from {result.searchPlan.candidates} retrieved · {result.searchPlan.documents} {result.searchPlan.documents === 1 ? "document" : "documents"} · {result.searchPlan.physicalPages} {result.searchPlan.physicalPages === 1 ? "identified page" : "identified pages"}. Search results are a sample.</p>
              <details><summary className="cursor-pointer">How these sources were found</summary>
                <p>Search terms can include alternative accounts. Only the linked excerpts are evidence.</p>
                {result.searchPlan.breakdown?.map(({term,refs})=><p key={term} className="break-words py-1">{term} · {refs.length?refs.map(ref=><a className="mr-2 underline" key={ref} href={"#matter-source-"+ref}>{ref}</a>):"No selected evidence"}</p>)}
              </details>
              {!!result.searchPlan.pages.length && (
                <p>
                  Physical PDF pages {result.searchPlan.pages.join(", ")} across this matter. Check
                  the document name for each match.
                </p>
              )}
              <nav aria-label="Jump to matching evidence" className="flex flex-wrap gap-2 pt-1">
                {result.passages.map(({ source }) => (
                  <a
                    key={source.sourceId}
                    href={"#matter-source-" + source.sourceId}
                    title={source.documentName}
                    aria-label={[source.sourceId, source.documentName, source.heading]
                      .filter(Boolean)
                      .join(" · ")}
                    className="rounded-md border bg-background px-2 py-1.5 text-xs hover:bg-muted focus-visible:ring-2"
                  >
                    {source.sourceId}
                    {source.pageStart ? " · p. " + source.pageStart : ""}
                    {source.ocr ? " · OCR" : ""}
                  </a>
                ))}
              </nav>
              {!!result.searchPlan.missing.length && (
                <p role="alert">
                  No indexed text for pages {result.searchPlan.missing.join(", ")}. Check the
                  original before drawing conclusions.
                </p>
              )}
              {result.searchPlan.unresolved && (
                <p role="alert">
                  I couldn’t identify the pages from this conversation. Include the physical PDF
                  numbers, for example “Compare pages 42 and 43”.
                </p>
              )}
              {result.searchPlan.overflow && (
                <p role="alert">
                  Ask for up to four pages between 1 and 8,000. This request could only be reviewed
                  in part.
                </p>
              )}
            </div>
          )}
          <p role="status">
            {result.useIndex ? (
              "Showing indexed matches. Pending and unsupported files may be missing."
            ) : (
              <>
                Searched {result.searched} of {result.total} recent files.{" "}
              </>
            )}
            {!result.useIndex && result.more && "Older files excluded."} Results may be incomplete.
          </p>
          <p>
            <strong>Matter record</strong> ·{" "}
            {[
              result.matter.reference,
              result.matter.title,
              result.matter.court,
              result.matter.status,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {(result.hasOCR || result.partial) && (
            <p role="status">
              Some pages may be missing or contain OCR errors. Check the originals. Answer
              generation is disabled for these results.
            </p>
          )}
          {result.report && (
            <article className="rounded-lg border p-4 space-y-2 break-words">
              <h3>Evidence briefing · {result.scopeInfo.documents} documents</h3>
              <p>
                {result.scopeInfo.distinct} distinct excerpts. Check whether the accounts are
                independent.
              </p>
              {result.scopeInfo.duplicates.map((ids) => (
                <p key={ids.join()}>Repeated text · {ids.join(", ")}</p>
              ))}
              {!result.scopeInfo.multiple && (
                <p>Find a second document with different text to assess this issue.</p>
              )}
              {result.scopeInfo.multiple && !result.enabled && (
                <p>
                  AI assessment unavailable. Review discrepancies, source quality and provider
                  settings.
                </p>
              )}
              <details>
                <summary>Review evidence briefing</summary>
                <pre className="font-sans whitespace-pre-wrap text-sm">{result.report}</pre>
              </details>
              <Button
                size="sm"
                variant="outline"
                onClick={() => downloadReport(result.report!, "evidence-briefing.txt")}
              >
                Download evidence briefing
              </Button>
            </article>
          )}
          {!!result.singleSource?.length && (
            <details className="rounded-lg border p-4 space-y-2 break-words">
              <summary>Claims to verify · {result.singleSource.length}</summary>
              <p>
                These patterns matched only one document in the retrieved excerpts. Other accounts
                may use different wording.
              </p>
              {result.singleSource.map((item, i) => (
                <p key={i}>
                  <a className="underline" href={"#matter-source-" + item.sourceId}>
                    {item.sourceId}
                  </a>{" "}
                  · “{item.quote}” {item.check}
                </p>
              ))}
            </details>
          )}
          {result.identityIssues?.map((issue) => (
            <article key={issue.label} className="rounded-lg border p-4 space-y-2 break-words">
              <h3>Check identity · {issue.label}</h3>
              <p>
                The short name could refer to another person. It is excluded from the chronology and
                comparisons. Check the originals before relying on these accounts. AI generation is
                disabled for this search.
              </p>
              {issue.entries.map((e) => (
                <p key={e.sourceId + e.quote}>
                  <a className="underline" href={"#matter-source-" + e.sourceId}>
                    {e.sourceId}
                  </a>{" "}
                  · “{e.quote}”
                </p>
              ))}
            </article>
          ))}
          {result.sequenceIssues?.map((issue) => (
            <article key={issue.reason + issue.label} className="rounded-lg border p-4 space-y-2">
              <h3>Check sequence · {issue.label}</h3>
              <p>{issue.reason}. Verify that both records refer to the same occurrence.</p>
              {issue.entries.map((e) => (
                <p key={e.sourceId + e.quote}>
                  <a className="underline" href={"#matter-source-" + e.sourceId}>
                    {e.sourceId}
                  </a>{" "}
                  · “{e.quote}”
                </p>
              ))}
            </article>
          ))}
          {result.comparisons?.map((group) => (
            <article key={group.kind + group.label} className="rounded-lg border p-4">
              <h3>
                {group.conflict ? "Different recorded" : "Matching recorded"} {group.kind} ·{" "}
                {group.label}
                {group.withinDocument ? " · within one document" : ""}
              </h3>
              <ul className="my-3 space-y-2">
                {group.entries.map((e) => (
                  <li key={e.sourceId + e.value}>
                    <a className="underline" href={"#matter-source-" + e.sourceId}>
                      {e.sourceId} · {e.value}
                    </a>
                    <span className="ml-2">“{e.quote}”</span>
                  </li>
                ))}
              </ul>
              <p>
                Check that the sources describe the same{" "}
                {group.label.startsWith("Invoice ") ? "invoice" : "event"} before relying on this
                comparison.
              </p>
            </article>
          ))}
          {result.accounts?.length > 0 ? (
            <EvidenceTimeline
              key={result.evidenceId}
              search
              open={open}
              accounts={result.accounts}
              accountCount={result.accountCount}
              sources={Object.fromEntries(
                result.passages.map(({ source: s }) => [
                  s.sourceId,
                  {
                    file: s.documentName,
                    label: [s.documentName, s.heading].filter(Boolean).join(" · "),
                    version: s.documentVersionId,
                  },
                ]),
              )}
            />
          ) : (
            result.timeline?.length > 1 && (
              <details className="rounded-lg border p-4">
                <summary className="cursor-pointer">
                  Recorded chronology · {result.timeline.length} entries
                </summary>
                <p className="my-2">
                  Only explicit dates with years from these excerpts are shown. Invoice dates have
                  no assumed time. Check each account against its source.
                </p>
                <ol className="space-y-2">
                  {result.timeline.map((item, i) => (
                    <li key={i}>
                      <a className="underline" href={"#matter-source-" + item.sourceId}>
                        {item.sourceId}
                      </a>{" "}
                      · “{item.quote}”
                      {item.support?.map((id) => (
                        <a key={id} href={"#matter-source-" + id} className="ml-2 underline">
                          Also recorded in {id}
                        </a>
                      ))}
                      {item.disputed && <strong className="ml-2">Accounts differ</strong>}
                    </li>
                  ))}
                </ol>
              </details>
            )
          )}
          {!result.passages.length ? (
            <p>No matching passages. Try specific names, dates or terms from the file.</p>
          ) : result.answer ? (
            <article className="rounded-lg border p-4">
              <h3>
                {result.assessed ? "AI case assessment" : "AI answer"} · Verify against the sources
              </h3>
              <p className="whitespace-pre-wrap">{result.answer}</p>
              {result.structured && (
                <p>
                  Quotes matched the cited excerpts. Check whether each quote supports the
                  interpretation.
                </p>
              )}
              {result.usage?.inputTokens != null && (
                <p className="text-xs">
                  Provider usage · {result.usage.inputTokens} input tokens ·{" "}
                  {result.usage.outputTokens} output tokens
                </p>
              )}
              <p>
                Cited sources ·{" "}
                {result.cited.map((id) => (
                  <a className="underline mr-2" key={id} href={`#matter-source-${id}`}>
                    {id}
                  </a>
                ))}
              </p>
              <Button size="sm" onClick={followUp}>
                Ask another question
              </Button>
            </article>
          ) : result.enabled ? (
            <div>
              <p>
                {result.local ? (
                  "The local model selects one excerpt. Check for conflicting accounts in the remaining sources."
                ) : (
                  <>
                    Generating repeats the search. Your question,{" "}
                    {result.previousQuestions?.length ?? 0} previous question(s) and the matching
                    excerpts below will be sent to{" "}
                    {result.providerName === "loopback"
                      ? "the private local model"
                      : result.providerName === "openai"
                        ? "OpenAI"
                        : "Lovable AI"}{" "}
                    ({result.model}). Check the evidence first.
                  </>
                )}
              </p>
              {!!result.previousQuestions?.length && !result.local && (
                <details className="my-2 break-words">
                  <summary>Review questions included for context</summary>
                  <ol className="list-decimal pl-5">
                    {result.previousQuestions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ol>
                </details>
              )}
              {result.canAssess && (
                <div className="my-3 space-y-2">
                  <p>
                    Compare the reviewed documents for support, limitations and questions to verify.
                    The draft will be included in your evidence briefing.
                  </p>
                  <Button disabled={busy} variant="outline" onClick={() => run(true, true)}>
                    Generate case assessment
                  </Button>
                </div>
              )}
              <Button disabled={busy} onClick={() => run(true)}>
                Generate answer
              </Button>
            </div>
          ) : (
            <p>
              Review the cited excerpts. Generation is disabled for conflicting values and register
              descriptions, or when no model is configured.
            </p>
          )}
          {current && <RoleReview question={current.question} passages={result.passages}/>}
          {result.passages.map(({ source, content, opening }) => (
            <article
              tabIndex={-1}
              id={"matter-source-" + source.sourceId}
              key={source.chunkId}
              className="rounded-lg border p-4 space-y-2"
            >
              <h3>
                {source.sourceId} · {source.documentName} · {source.heading}
              </h3>
              {opening && (
                <p className="text-sm">
                  Suggested from {opening.page ? "page " + opening.page : "the opening excerpt"}
                  {opening.ocr ? " (OCR, verify original)" : ""}
                  {opening.kind && " · " + opening.kind}
                  {opening.reference && " · Reference " + opening.reference}
                </p>
              )}
              {result.metadata
                ?.filter((item) => item.sourceId === source.sourceId)
                .map((item) => (
                  <details key={item.sourceId} className="text-sm">
                    <summary className="cursor-pointer">
                      Suggested classification and recorded details · {item.fields.length}
                    </summary>
                    <p>Extracted from this excerpt. Verify dates and identifiers before use.</p>
                    <ul>
                      {item.fields.map((field) => (
                        <li key={field.label + field.value}>
                          <strong>{field.label}</strong> · {field.value}{" "}
                          <span className="text-muted-foreground">“{field.quote}”</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
              <blockquote className="whitespace-pre-wrap break-words">{content}</blockquote>
              {source.documentVersionId && (
                <Button variant="outline" size="sm" onClick={() => open(source.documentVersionId!)}>
                  Download cited version
                </Button>
              )}
            </article>
          ))}
        </>
      )}
    </section>
  );
}


function RoleReview({question,passages}:{question:string;passages:{content:string;source:{sourceId:string}}[]}){
  const matches=passages.map(({content,source})=>({cue:evidenceCue(question,content),id:source.sourceId})).filter(({cue})=>cue);
  if(!matches.length)return null;
  return <section className="space-y-2 rounded-lg border p-4 text-sm">
    <h3 className="font-medium">Check the accounts</h3>
    <p>These clues compare wording with your question. Check who acted and what was denied in the original.</p>
    {Array.from(new Set(matches.map(m=>m.cue)),cue=><div key={cue} className="flex flex-wrap gap-2">{cue}
      {matches.filter(m=>m.cue===cue).map(m=><a key={m.id} className="underline" href={"#matter-source-"+m.id}>{m.id}</a>)}
    </div>)}
  </section>
}
