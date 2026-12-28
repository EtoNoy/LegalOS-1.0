import { FirmEvidenceSearch } from "./firm-evidence-search";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { discoverWorkspace } from "@/lib/legalos/ai/search.functions";
import { discoveryRequest } from "@/lib/legalos/ai/discovery";
import { Button } from "@/components/ui/button";
import type { GlobalSearchRequest } from "./global-search-context";

export function RecordDiscovery({
  firmId,
  question,
  open,
  includeEvidence,
}: {
  includeEvidence?: boolean;
  firmId: string;
  question: string;
  open: (r: GlobalSearchRequest) => void;
}) {
  const search = useServerFn(discoverWorkspace);
  const { mutate, data, reset, isPending, isError } = useMutation({
    mutationFn: () => search({ data: { firmId, question } }),
    retry: false,
    gcTime: 0,
  });
  const [kind, setKind] = useState("");
  useEffect(() => {
    if (!data && !isPending) return;
    const hide = () => reset();
    const onVisibility = () => {
      if (document.hidden) hide();
    };
    const timer = setTimeout(hide, 120000);
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [data, isPending, reset]);
  const kinds = [...new Set(data?.map((row) => row.kind))];
  const shown = data?.filter((row) => !kind || kind === row.kind) ?? [];
  return (
    <section className="my-2 rounded-lg border p-3" aria-label="Record discovery">
      <Button
        size="sm"
        variant="outline"
        disabled={isPending || question.length > 500}
        onClick={() => {
          setKind("");
          mutate();
        }}
      >
        {isPending ? "Searching records…" : "Search across records"}
      </Button>
      {!data && !isPending && !isError && (
        <p className="mt-1 text-xs text-muted-foreground">
          Include notes, events, evidence, billing and related records.
        </p>
      )}
      {includeEvidence && (
        <FirmEvidenceSearch
          firmId={firmId}
          question={question}
          open={open}
          runRecords={() => {
            if (!isPending) {
              setKind("");
              mutate();
            }
          }}
        />
      )}
      {isError && <p role="alert">Record search unavailable. Check your access and try again.</p>}
      {data && (
        <>
          <div className="my-2 flex flex-wrap items-center justify-between gap-2">
            <small role="status">{shown.length} ranked matches · up to 30 results</small>
            <Button size="sm" variant="ghost" onClick={() => reset()}>
              Clear results
            </Button>
            {kinds.length > 1 && (
              <select
                aria-label="Filter by record type"
                className="select-field w-full"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="">All matching types</option>
                {kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            )}
          </div>
          {shown.map((row) => {
            const target = discoveryRequest(row);
            return (
              <button
                type="button"
                className="search-result break-words"
                key={row.kind + row.record}
                onClick={() => open(target)}
              >
                <strong>{row.title}</strong>
                <small>
                  {row.kind}
                  {row.matter && row.matter !== row.title ? " · " + row.matter : ""}
                </small>
                <span>
                  {target.destination === "matters"
                    ? "Open matter · " + target.tab
                    : target.destination === "drafting"
                      ? "Open matter drafts"
                      : "Open " + target.kind.toLowerCase()}
                </span>
              </button>
            );
          })}
        </>
      )}
    </section>
  );
}
