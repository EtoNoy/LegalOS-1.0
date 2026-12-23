import { useState, useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { searchMatter } from "@/lib/legalos/ai/search.functions";
import { createFirmDocumentVersionDownloadUrl } from "@/lib/legalos/firm.functions";

export function MatterSearch({ firmId, matterId }: { firmId: string; matterId: string }) {
  return <MatterSearchSession key={firmId + "/" + matterId} firmId={firmId} matterId={matterId} />;
}

function MatterSearchSession({ firmId, matterId }: { firmId: string; matterId: string }) {
  const search = useServerFn(searchMatter);
  const download = useServerFn(createFirmDocumentVersionDownloadUrl);
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof search>>>();
  type Turn = {
    question: string;
    answer: string | null;
    sources: { version: string; label: string }[];
  };
  const [history, setHistory] = useState<Turn[]>([]);
  const [current, setCurrent] = useState<Turn>();
  const input = useRef<HTMLInputElement>(null);
  const [composing, setComposing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function run(generate = false) {
    const prompt = question.trim();
    if (!prompt || request.current || (generate && !result?.enabled)) return;
    const previous =
      current && current.question !== prompt ? [...history, current].slice(-3) : history;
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
          prompt,
          generate,
          ...(previous.length ? { previousQuestions: previous.map((turn) => turn.question) } : {}),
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
            : { question: turn.question, answer: null, sources: [] },
        ),
      );
      setCurrent({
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
      });
      setResult(response);
    } catch {
      if (controller.signal.aborted) return;
      setHistory([]);
      setCurrent(undefined);
      setResult(undefined);
      setError(
        generate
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
        sources again. Leaving this workspace clears the chat.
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
          Hosted search returns up to eight excerpts. Hosted PDF indexing accepts up to 8 MiB, 200
          pages and 512 excerpts, including scanned pages. On-demand search covers up to 12 recently
          updated, non-archived files. Supports verified digital PDF (up to 50 pages), TXT, CSV and
          DOCX body text up to 1 MiB each and 3 MiB total.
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
        <Button disabled={busy || !question.trim()}>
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
            </p>
          )}
          {result.local && (
            <p>
              Local semantic search · {result.indexed} passages indexed · {result.hits} reused. OCR
              covers up to four scanned pages or images. Verify recognised text against the
              original. {result.partial && "Some passages or pages were skipped."}
            </p>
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
                {group.kind.endsWith("times") ? "event" : "invoice"} before relying on this
                comparison.
              </p>
            </article>
          ))}
          {result.timeline?.length > 1 && (
            <details className="rounded-lg border p-4">
              <summary className="cursor-pointer">
                Recorded chronology · {result.timeline.length} entries
              </summary>
              <p className="my-2">
                Only explicit dates with years from these excerpts are shown. Invoice dates have no
                assumed time. Check each account against its source.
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
          )}
          {!result.passages.length ? (
            <p>No matching passages. Try specific names, dates or terms from the file.</p>
          ) : result.answer ? (
            <article className="rounded-lg border p-4">
              <h3>AI answer · Verify against the sources</h3>
              <p className="whitespace-pre-wrap">{result.answer}</p>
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
                    Generating repeats the search. Your question, {history.length} previous
                    question(s) and the matching excerpts below will be sent to{" "}
                    {result.providerName === "loopback"
                      ? "the private local model"
                      : result.providerName === "openai"
                        ? "OpenAI"
                        : "Lovable AI"}{" "}
                    ({result.model}). Check the evidence first.
                  </>
                )}
              </p>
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
          {result.passages.map(({ source, content, opening }) => (
            <article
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
