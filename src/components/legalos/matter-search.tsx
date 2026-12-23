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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function run(generate = false) {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    setResult(undefined);
    try {
      setResult(
        await search({
          data: {
            firmId,
            matterId,
            prompt: question,
            generate,
            ...(generate ? { reviewed: result?.evidenceId } : {}),
          },
          signal: controller.signal,
        }),
      );
    } catch {
      setError(
        generate
          ? "Answer unavailable. Search again and review the current sources before retrying."
          : "Search unavailable. Check your matter access and test workspace configuration.",
      );
    } finally {
      setBusy(false);
    }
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
      <p>Use synthetic files only.</p>
      <details><summary>Search coverage and file limits</summary>
        <p>Hosted search returns up to eight excerpts. Hosted PDF indexing
        accepts up to 8 MiB, 200 pages and 512 excerpts, including scanned pages. On-demand search
        covers up to 12 recently updated, non-archived files. Supports verified digital PDF (up to
        50 pages), TXT, CSV and DOCX body text up to 1 MiB each and 3 MiB total.
      </p></details>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <label className="flex-1">
          Question or keywords
          <input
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
              <p>Cited sources · {result.cited.join(", ")}</p>
            </article>
          ) : result.enabled ? (
            <div>
              <p>
                {result.local
                  ? "The local model selects one excerpt. Check for conflicting accounts in the remaining sources."
                  : "Generating an answer repeats the search and sends the question and matching excerpts through Lovable AI."}
              </p>
              <Button onClick={() => run(true)}>Generate answer</Button>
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
