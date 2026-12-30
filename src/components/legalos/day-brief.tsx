import { dayPlan } from "@/lib/legalos/ai/day-plan";
import type { Queue, Workload } from "@/lib/legalos/ai/workload";
export function DayBrief({
  counts,
  zone,
  updated,
  show,
}: {
  counts: Workload;
  zone: string;
  updated: number;
  show: (queue: Queue) => void;
}) {
  const items = dayPlan(counts);
  return (
    <section
      aria-label="Daily briefing"
      className="mt-4 w-full rounded-2xl border bg-card p-4 text-left text-sm shadow-sm"
    >
      <div className="flex flex-wrap justify-between gap-1">
        <strong>Daily briefing</strong>
        <span className="text-xs text-muted-foreground">
          {new Date(updated).toLocaleString("en-AU", {
            timeZone: zone,
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "numeric",
            minute: "2-digit",
            timeZoneName: "short",
          })}
        </span>
      </div>
      {counts.courtDatesAvailable === false && (
        <p className="mt-2">Court status unavailable. Check the calendar.</p>
      )}
      {!items.length && <p>No flags in available dashboard categories.</p>}
      {items.map(({ label, count, queue }, i) => (
        <div key={label} className="flex flex-wrap items-center gap-2 border-b py-2 last:border-0">
          <b className="rounded-lg bg-muted px-2 py-1">{count}</b>
          <span className={i === 0 ? "font-semibold" : ""}>{label}</span>
          {queue && (
            <button
              className="ml-auto underline underline-offset-4"
              aria-label={"Show " + queue}
              onClick={() => show(queue)}
            >
              View →
            </button>
          )}
        </div>
      ))}
      <p className="mt-2 text-xs text-muted-foreground">
        Dashboard priorities · categories may overlap. Verify deadlines in the original records.
      </p>
    </section>
  );
}
