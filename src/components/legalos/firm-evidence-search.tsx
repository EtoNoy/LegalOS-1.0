import { useEffect, useState } from "react";
import { evidenceCue } from "@/lib/legalos/ai/firm-evidence";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { searchFirmEvidence } from "@/lib/legalos/ai/search.functions";
import { Button } from "@/components/ui/button";
import type { GlobalSearchRequest } from "./global-search-context";

export function FirmEvidenceSearch({
  firmId,
  question,
  open,
  runRecords,
}: {
  runRecords?: () => void;
  firmId: string;
  question: string;
  open: (request: GlobalSearchRequest) => void;
}) {
  const search = useServerFn(searchFirmEvidence);
  const [matter, setMatter] = useState("");
  const { data, isPending, isError, mutate, reset } = useMutation({
    mutationFn: () => search({ data: { firmId, question } }),
    gcTime: 0,
    retry: false,
  });
  useEffect(() => {
    if (!data && !isPending) return;
    const clear = () => {
      reset();
      setMatter("");
    };
    const hide = () => {
      if (document.hidden) clear();
    };
    const timeout = window.setTimeout(clear, 120000);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", clear);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", clear);
    };
  }, [data, isPending, reset]);
  const matters = new Map(data?.map((hit) => [hit.matter_id, hit.matter]));
  const shown = data?.filter((hit) => !matter || hit.matter_id === matter) ?? [];
  return (
    <section className="mt-2 mb-3 rounded-lg border p-3" aria-label="Evidence search">
      <Button
        size="sm"
        type="button"
        disabled={isPending || question.length > 500}
        onClick={() => {
          setMatter("");
          runRecords?.();
          mutate();
        }}
      >
        {isPending
          ? "Searching evidence…"
          : runRecords
            ? "Search records + document text"
            : "Search inside documents"}
      </Button>
      {isError && (
        <p role="alert">
          Evidence search unavailable. Check your access and hosted index settings.
        </p>
      )}
      {data && (
        <>
          <p role="status">
            {data.length ? data.length + " matching excerpts" : "No matching excerpts"}. Current
            indexed files in accessible matters only. Check who did what and whether the account is
            disputed.
          </p>
          {data.length > 0 && (
            <div className="my-2 flex flex-wrap items-center gap-2">
              {matters.size > 1 && (
                <select
                  className="select-field min-w-0 max-w-full"
                  aria-label="Filter excerpts by matter"
                  value={matter}
                  onChange={(e) => setMatter(e.target.value)}
                >
                  <option value="">All matching matters ({matters.size})</option>
                  {[...matters].map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
              <small>
                {new Set(shown.map((hit) => hit.id)).size} documents · {shown.length} excerpts shown
              </small>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  reset();
                  setMatter("");
                }}
              >
                Clear excerpts
              </Button>
            </div>
          )}
          {shown.map((hit) => (
            <button
              key={hit.version + "/" + hit.ordinal}
              type="button"
              className="search-result break-words"
              onClick={() =>
                open({ id: hit.id, kind: "Document", title: hit.name, destination: "documents" })
              }
            >
              <strong>
                {hit.name} · v{hit.version_number}
              </strong>
              <small>
                {hit.matter} ·{" "}
                {hit.page_number ? "Page " + hit.page_number : "Excerpt " + hit.ordinal}
                {hit.is_ocr ? " · OCR — verify original" : ""}
              </small>
              {evidenceCue(question, hit.body) && (
                <small className="font-medium text-amber-800 dark:text-amber-300">
                  {evidenceCue(question, hit.body)} · Verify in context
                </small>
              )}
              <div className="my-1 text-sm">“{hit.body}”</div>
              <span>Open document</span>
            </button>
          ))}
        </>
      )}
    </section>
  );
}
