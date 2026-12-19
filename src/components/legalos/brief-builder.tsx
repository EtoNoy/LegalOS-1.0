import { comparePlan, parsePlan, savePlan } from "@/lib/legalos/brief-plan";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { ProfilePages } from "./profile-pages";
import { briefSources } from "@/lib/legalos/brief.functions";
import { checkSelection, type Entry } from "@/lib/legalos/brief";
import { createFirmDocumentDownloadUrl } from "@/lib/legalos/firm.functions";
import { readDocumentDownload } from "@/lib/legalos/document-download";

function download(file: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
}
export function BriefBuilder({
  userId,
  ...scope
}: {
  userId: string | null | undefined;
  firmId: string;
  matterId: string;
  clientId: string;
}) {
  const list = useServerFn(briefSources),
    ticket = useServerFn(createFirmDocumentDownloadUrl);
  const [offset, setOffset] = useState(0);
  const sources = useQuery({
    queryKey: ["brief", userId, scope, offset],
    gcTime: 0,
    staleTime: 0,
    retry: false,
    queryFn: ({ signal }) => list({ data: { ...scope, offset }, signal }),
  });
  const [entries, set] = useState<Entry[]>([]);
  const [notes, write] = useState("");
  const [status, report] = useState("");
  const [busy, setBusy] = useState(false);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  const size = entries.reduce((n, e) => n + e.size, 0);
  function change(i: number, patch: Partial<Pick<Entry, "label" | "pages">>) {
    set(entries.map((e, j) => (i === j ? { ...e, ...patch } : e)));
  }
  function move(i: number, d: number) {
    const next = entries.slice();
    next.splice(i + d, 0, ...next.splice(i, 1));
    set(next);
  }
  function save() {
    try {
      download(savePlan(scope, entries, notes), "confidential-brief-plan.json");
      report("Plan download requested. Keep this confidential file in approved storage.");
    } catch {
      report("Check exhibit titles and plan size before saving.");
    }
  }
  async function restore(file: File) {
    if (job.current) return;
    const controller = new AbortController();
    job.current = controller;
    setBusy(true);
    report("Checking plan and current versions…");
    try {
      if (file.size > 262144) throw Error();
      const plan = parsePlan(await file.text(), scope);
      controller.signal.throwIfAborted();
      const result = await list({
        data: { ...scope, offset: 0, ids: plan.entries.map((e) => e.id) },
        signal: controller.signal,
      });
      controller.signal.throwIfAborted();
      const { changes, revised } = comparePlan(plan.entries, result.files);
      if (
        (changes.length || entries.length || notes) &&
        !window.confirm(
          [
            ...(changes.length
              ? [
                  "Sources have changed. Check page ranges and titles against the new versions.",
                  ...changes,
                ]
              : []),
            "Replace this draft with the saved plan using current versions?",
          ].join("\n"),
        )
      ) {
        report("Current draft retained.");
        return;
      }
      set(revised);
      write(plan.notes);
      report(
        changes.length
          ? "Updated to current versions. Check titles and page ranges before assembly."
          : "Restored plan. Review instructions and selections before assembly.",
      );
    } catch {
      report(
        controller.signal.aborted
          ? "Cancelled."
          : "Cannot open this plan. Check the matter, file format, size and access to all sources. Your draft is unchanged.",
      );
    } finally {
      job.current = null;
      setBusy(false);
    }
  }
  async function build() {
    if (job.current) return;
    const controller = new AbortController();
    job.current = controller;
    const signal = controller.signal;
    setBusy(true);
    report("Checking current versions…");
    let stage = "Access or source versions changed. Refresh and review your selection.";
    try {
      const verify = async () => {
        const result = await list({
          data: { ...scope, offset: 0, ids: entries.map((e) => e.id) },
          signal,
        });
        checkSelection(entries, result.files);
        signal.throwIfAborted();
        return [result.matter.reference, result.matter.title].filter(Boolean).join("  /  ");
      };
      const title = await verify();
      const { assembleBrief, AssemblyFailure } = await import("@/lib/legalos/brief-assembly");
      const failure =
        "Check the cover length and use standard Western European text for titles and instructions.";
      stage = failure;
      const bytes = await assembleBrief(
        title,
        notes,
        entries,
        async (e) => {
          const number = entries.indexOf(e) + 1;
          report("Verifying exhibit " + number + " of " + entries.length + "…");
          stage = "Could not verify exhibit " + number + ". Refresh and check access and version.";
          const link = await ticket({ data: { firmId: scope.firmId, documentId: e.id }, signal });
          if (link.fileSize !== e.size || link.contentSha256 !== e.hash) throw Error();
          const file = await readDocumentDownload(link, signal);
          stage =
            "Check exhibit " +
            number +
            " for valid page ranges, a short title and a readable, unencrypted, flattened PDF. Maximum 250 source pages overall.";
          return file.arrayBuffer();
        },
        signal,
      ).catch((error: unknown) => {
        if (error instanceof AssemblyFailure) stage = error.message;
        throw error;
      });
      stage = "Final access or version check failed. Review your sources.";
      if ((await verify()) !== title) throw Error();
      signal.throwIfAborted();
      download(
        new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
        "confidential-brief.pdf",
      );
      report("Download requested. Review every page before sharing.");
    } catch {
      report(signal.aborted ? "Assembly cancelled." : stage);
    } finally {
      job.current = null;
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4 py-4">
      <h2 className="text-xl font-semibold">Brief to counsel</h2>
      <p>
        Build a confidential working copy on this device. Leaving this tab clears your draft.
        Nothing is sent to counsel.
      </p>
      <p className="notice-band">
        Use reviewed, flattened PDFs only. Page selection is not redaction. Hidden data may remain.
        Check the copy against originals, including signatures, before sharing.
      </p>
      <fieldset disabled={busy} className="space-y-2 rounded-lg border p-4">
        <h3 className="font-semibold">Save or resume work</h3>
        <p className="text-sm">
          The unencrypted plan contains instructions, filenames, version details and selections.
          Store it securely. Reopening checks access and flags changed sources. Only open plans from
          trusted colleagues.
        </p>
        <div className="flex flex-wrap gap-3 items-center">
          <Button
            variant="outline"
            onClick={save}
            disabled={!entries.length || entries.some((e) => !e.label.trim())}
          >
            Save plan
          </Button>
          <label className="text-sm">
            Open plan{" "}
            <input
              className="max-w-full"
              type="file"
              accept=".json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void restore(file);
              }}
            />
          </label>
        </div>
      </fieldset>
      <fieldset disabled={busy} className="grid min-w-0 gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <h3 className="font-semibold">1 · Choose matter documents</h3>
          <p className="text-sm">
            Showing current PDFs with recorded fingerprints, excluding archives. Up to 20 exhibits,
            32 MiB and 250 selected pages.
          </p>
          <Button variant="outline" size="sm" onClick={() => sources.refetch()}>
            Refresh sources
          </Button>
          {sources.isError ? (
            <p role="alert">Sources unavailable. Refresh or check matter access.</p>
          ) : sources.isPending ? (
            <p>Loading…</p>
          ) : (
            <>
              {!sources.data.files.length && <p>No eligible PDFs on this page.</p>}
              {sources.data.files.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-3 border-b py-2">
                  <div className="min-w-0 break-words">
                    {e.name}
                    <div className="text-sm text-muted-foreground">
                      Version {e.version} · {Math.ceil(e.size / 1024)} KiB
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={"Add " + e.name}
                    disabled={
                      entries.some((a) => a.id === e.id) ||
                      entries.length >= 20 ||
                      size + e.size > 33554432
                    }
                    onClick={() => set([...entries, { ...e, label: e.name, pages: "" }])}
                  >
                    Add
                  </Button>
                </div>
              ))}
              <ProfilePages
                label="PDF records"
                offset={offset}
                size={50}
                shown={Math.max(0, Math.min(50, sources.data.total - offset))}
                total={sources.data.total}
                change={setOffset}
              />
            </>
          )}
        </div>
        <div className="min-w-0 space-y-3">
          <h3 className="font-semibold">2 · Arrange exhibits and instructions</h3>
          <label>
            Instructions for counsel
            <textarea
              className="field w-full"
              rows={5}
              maxLength={1800}
              value={notes}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <p>
            {entries.length} exhibits · {(size / 1048576).toFixed(2)} MiB
          </p>
          {entries.map((e, i) => (
            <div key={e.id} className="space-y-2 rounded-lg border p-3">
              <strong className="break-words">
                {i + 1}. {e.name} · v{e.version}
              </strong>
              <label className="block">
                Index title
                <input
                  className="field w-full"
                  value={e.label}
                  onChange={(event) => change(i, { label: event.target.value })}
                />
              </label>
              <label className="block">
                Source pages
                <input
                  className="field w-full"
                  placeholder="All pages or e.g. 1, 3-5"
                  maxLength={250}
                  value={e.pages}
                  onChange={(event) => change(i, { pages: event.target.value })}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={!i} onClick={() => move(i, -1)}>
                  Up
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={i === entries.length - 1}
                  onClick={() => move(i, 1)}
                >
                  Down
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => set(entries.filter((a) => a.id !== e.id))}
                >
                  Remove
                </Button>
              </div>
            </div>
          ))}
          <Button
            disabled={!entries.length || entries.some((e) => !e.label.trim()) || sources.isError}
            onClick={build}
          >
            Download indexed PDF
          </Button>
        </div>
      </fieldset>
      <p role="status">{status}</p>
      {busy && (
        <Button variant="outline" onClick={() => job.current?.abort()}>
          Cancel
        </Button>
      )}
    </section>
  );
}
