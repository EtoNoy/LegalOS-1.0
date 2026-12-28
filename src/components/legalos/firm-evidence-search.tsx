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
}: {
  firmId: string;
  question: string;
  open: (request: GlobalSearchRequest) => void;
}) {
  const search = useServerFn(searchFirmEvidence);
  const { data, isPending, isError, mutate } = useMutation({
    mutationFn: () => search({ data: { firmId, question } }),
    gcTime: 0,
    retry: false,
  });
  return (
    <section className="mt-2 mb-3 rounded-lg border p-3" aria-label="Evidence search">
      <Button
        size="sm"
        type="button"
        disabled={isPending || question.length > 500}
        onClick={() => mutate()}
      >
        {isPending ? "Searching evidence…" : "Search inside documents"}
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
          {data.map((hit) => (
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
