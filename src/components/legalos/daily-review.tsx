import { useEffect, useState, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { reviewSteps } from "@/lib/legalos/ai/daily";
import { dailyBrief } from "@/lib/legalos/ai/daily.functions";
import { Button } from "@/components/ui/button";
import type { GlobalSearchRequest } from "./global-search-context";
export default function DailyReview({
  firmId,
  matterId,
  zone,
  back,
  open,
  plan,
}: {
  firmId: string;
  matterId: string;
  zone: string;
  back: () => void;
  open: (r: GlobalSearchRequest) => void;
  plan: (title: string, steps: string[] | undefined) => void;
}) {
  const run = useServerFn(dailyBrief);
  const [request, change] = useState<{ reviewed?: string }>({});
  const [data, set] = useState<Awaited<ReturnType<typeof dailyBrief>>>();
  const [error, fail] = useState(false);
  const [confirmed, confirm] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    set(undefined);
    fail(false);
    confirm(false);
    if (panel.current) panel.current.scrollTop = 0;
    void run({ data: { firmId, matterId, zone, ...request }, signal: controller.signal })
      .then((r) => {
        if (!controller.signal.aborted) set(r);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [request, firmId, matterId, zone, run]);
  return (
    <div ref={panel} className="ask-matter space-y-4 text-sm [overflow-wrap:anywhere]">
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="outline" onClick={back}>
          Back to Ask
        </Button>
        {(error || data) && (
          <Button variant="outline" onClick={() => change({})}>
            Refresh sources
          </Button>
        )}
      </div>
      {error ? (
        <p role="alert">
          Unable to verify this brief. Check access and refresh the sources before trying again.
        </p>
      ) : !data ? (
        <p role="status">
          {request.reviewed
            ? "Generating and checking citations…"
            : "Checking records and supporting evidence…"}
        </p>
      ) : (
        <>
          <h3 className="text-lg font-semibold">{data.matter.title}</h3>
          <p>
            {data.matter.reference} · {data.date} · {zone}
          </p>
          <p className="text-xs text-muted-foreground">
            Up to four open tasks, one past and three upcoming scheduled events, and four relevant
            document excerpts. Check original deadlines.{" "}
            {data.limited && "Additional operational records omitted."}{" "}
            {data.partial && "Document coverage incomplete."}{" "}
            {data.ocr && "OCR requires verification."}
          </p>
          {data.answer && (
            <section className="rounded-xl border bg-card p-4">
              <h4 className="font-semibold">AI briefing · solicitor review required</h4>
              <p className="whitespace-pre-wrap">{data.answer}</p>
            </section>
          )}
          {data.flags.length > 0 && <h4 className="font-semibold">Cross-record checks</h4>}
          {data.flags.map((f, i) => (
            <p key={i}>
              {f.text}{" "}
              {f.refs.map((ref) => (
                <button
                  key={ref}
                  className="mx-1 underline"
                  onClick={() =>
                    panel.current
                      ?.querySelector<HTMLElement>('[data-source="' + ref + '"]')
                      ?.focus()
                  }
                >
                  {ref}
                </button>
              ))}
            </p>
          ))}
          <h4 className="font-semibold">Supporting records · {data.sources.length}</h4>
          {data.sources.map((s, i) => (
            <section
              key={i}
              data-source={"S" + (i + 1)}
              tabIndex={-1}
              className="rounded-xl border p-3 space-y-2 focus:ring-2"
            >
              <strong>
                S{i + 1} · {s.label}
                {s.page ? " · p. " + s.page : ""}
              </strong>
              <p className="whitespace-pre-wrap">{s.content}</p>
              <button
                className="underline"
                onClick={() =>
                  open(
                    s.kind === "Task"
                      ? { destination: "tasks", id: s.target, kind: "Task", title: s.content }
                      : s.kind === "Document"
                        ? {
                            destination: "documents",
                            id: s.target,
                            kind: "Document",
                            title: s.label,
                          }
                        : {
                            destination: "matters",
                            tab: "dates",
                            id: matterId,
                            kind: "Matter",
                            title: data.matter.title,
                          },
                  )
                }
              >
                {s.kind === "Event" ? "Open matter dates" : "Open " + s.kind.toLowerCase()}
              </button>
            </section>
          ))}
          {!data.answer &&
            (data.enabled ? (
              <div className="space-y-3 rounded-xl border p-4">
                <label className="block">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => confirm(e.target.checked)}
                  />{" "}
                  I reviewed these records and approve sending the displayed task and event text,
                  excerpts, date and time zone to {data.provider} ({data.model}). Provider charges
                  may apply.
                </label>
                <Button disabled={!confirmed} onClick={() => change({ reviewed: data.digest })}>
                  Generate cited briefing
                </Button>
              </div>
            ) : (
              <p>
                Generation requires a configured structured model, an open task or scheduled event
                and eligible document evidence. Resolve source conflicts or coverage issues first.
              </p>
            ))}
          <Button
            variant="outline"
            onClick={() => plan(data.matter.title, reviewSteps(data.flags))}
          >
            Prepare an action plan
          </Button>
        </>
      )}
    </div>
  );
}
