import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { checkDocumentVersion } from "@/lib/legalos/document-integrity.functions";
import { useScheduleZone } from "./schedule-zone";

type Scope = { firmId: string; documentId: string; versionId: string };
type Report = Awaited<ReturnType<typeof checkDocumentVersion>>;

export function DocumentIntegrity(scope: Scope) {
  const check = useServerFn(checkDocumentVersion);
  const zone = useScheduleZone();
  const controller = useRef<AbortController | null>(null);
  const [result, setResult] = useState<Report | "pending" | "error" | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function run() {
    const request = new AbortController();
    controller.current = request;
    setResult("pending");
    try {
      const { firmId, documentId, versionId } = scope;
      const report = await check({
        data: { firmId, documentId, versionId },
        signal: request.signal,
      });
      if (!request.signal.aborted) setResult(report);
    } catch {
      if (!request.signal.aborted) setResult("error");
    }
  }
  const report = typeof result === "object" ? result : null;
  return (
    <div className="mt-1 text-xs">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={result === "pending"}
        onClick={() => void run()}
      >
        {result === "pending"
          ? "Checking stored file…"
          : result
            ? "Check again"
            : "Check stored file"}
      </Button>
      {result === "error" && (
        <p role="alert">Check unavailable. Refresh the record or retry shortly.</p>
      )}
      {report && (
        <div
          className="document-version-checksum"
          role={report.outcome === "different" ? "alert" : "status"}
        >
          {report.outcome === "different" ? (
            <strong className="text-destructive">
              Size or fingerprint mismatch. Do not open this file. Contact your administrator.
            </strong>
          ) : report.outcome === "match" ? (
            <strong>Stored bytes match the upload record.</strong>
          ) : (
            <strong>Comparison incomplete. The upload record lacks a size or fingerprint.</strong>
          )}
          <span>
            Server SHA-256 · {report.size.toLocaleString("en-AU")} bytes ·{" "}
            {new Date(report.checkedAt).toLocaleString("en-AU", {
              timeZone: zone,
              timeZoneName: "short",
            })}
          </span>
          <code>{report.digest}</code>
          <span>This check does not detect malware or confirm authorship.</span>
        </div>
      )}
    </div>
  );
}
