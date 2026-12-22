import { useState, useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { searchMatter } from "@/lib/legalos/ai/search.functions";
import { createFirmDocumentVersionDownloadUrl } from "@/lib/legalos/firm.functions";

export function MatterSearch({ firmId, matterId }: { firmId: string; matterId: string }) {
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
          data: { firmId, matterId, prompt: question, generate },
          signal: controller.signal,
        }),
      );
    } catch {
      setError("Search unavailable. Check your matter access and test workspace configuration.");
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
    <section className="profile-section space-y-4">
      <h2>Matter AI · Test workspace</h2>
      <p>
        Use synthetic files only. Search looks for matching passages in up to 12 recently updated,
        non-archived files. Supports verified digital PDF (up to 50 pages), TXT, CSV and DOCX body
        text up to 1 MiB each and 3 MiB total.
      </p>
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
          {result.local && (
            <p>
              Local semantic search · {result.indexed} passages indexed · {result.hits} reused. OCR
              covers up to four scanned pages or images. Verify recognised text against the
              original. {result.partial && "Some passages or pages were skipped."}
            </p>
          )}
          <p role="status">
            Searched {result.searched} of {result.total} recent files.{" "}
            {result.more && "Older files excluded."} Results may be incomplete.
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
            <p>AI answers are disabled. Search results are excerpts from the files.</p>
          )}
          {result.passages.map(({ source, content }) => (
            <article key={source.chunkId} className="rounded-lg border p-4 space-y-2">
              <h3>
                {source.sourceId} · {source.documentName} · {source.heading}
              </h3>
              <blockquote className="whitespace-pre-wrap break-words">{content}</blockquote>
              <Button variant="outline" size="sm" onClick={() => open(source.documentVersionId)}>
                Download cited version
              </Button>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
