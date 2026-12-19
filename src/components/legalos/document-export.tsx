import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportDocumentRegister } from "@/lib/legalos/document-export.functions";
import { exportLimit, exportRequest } from "@/lib/legalos/document-export";

export function DocumentExport({
  request,
  disabled,
}: {
  request: { expected: number };
  disabled: boolean;
}) {
  const run = useServerFn(exportDocumentRegister);
  const pending = useRef<AbortController | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => () => pending.current?.abort(), []);
  const tooMany = request.expected > exportLimit;
  async function download() {
    if (pending.current) return;
    const input = exportRequest.safeParse(request);
    if (!input.success) {
      setMessage("Check the current filters before exporting.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("");
    try {
      const result = await run({ data: input.data, signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!result.csv) {
        setMessage(
          result.error === "size"
            ? "Export too large. Narrow your filters."
            : result.error === "changed"
              ? "Records changed. Refresh before exporting."
              : "Export unavailable. Refresh and check access.",
        );
        return;
      }
      const url = URL.createObjectURL(
        new Blob(["\uFEFF", result.csv], { type: "text/csv;charset=utf-8;" }),
      );
      const link = document.createElement("a");
      try {
        link.href = url;
        link.download = "legalos-documents-" + new Date().toISOString().slice(0, 10) + ".csv";
        document.body.appendChild(link);
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch {
      if (!controller.signal.aborted) setMessage("Export failed. Refresh the register and retry.");
    } finally {
      if (pending.current === controller) pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="flex flex-col items-start gap-1">
      {busy ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            pending.current?.abort();
            pending.current = null;
            setBusy(false);
            setMessage("Export cancelled.");
          }}
        >
          Cancel export
        </Button>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || !request.expected || tooMany}
          onClick={() => void download()}
          title="All matching metadata, including unloaded pages. Up to 1,000 records and 4 MiB."
        >
          <Download size={14} /> Export CSV
          {!tooMany && request.expected > 0 ? ` (${request.expected})` : ""}
        </Button>
      )}
      {tooMany && <span className="text-xs">Filter to 1,000 records or fewer.</span>}
      {message && (
        <span role="status" className="text-xs">
          {message}
        </span>
      )}
    </div>
  );
}
