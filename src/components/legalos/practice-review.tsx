import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { loadPracticeReview } from "@/lib/legalos/practice-review.functions";
import { createFirmTasksBatch } from "@/lib/legalos/firm.functions";
import {
  workload,
  handover,
  plan,
  proposals,
  type Board,
  type Member,
} from "@/lib/legalos/practice-review";
import { wallInput } from "@/lib/legalos/scheduling";
import { ProfilePages } from "./profile-pages";

type Scope = { firmId: string; zone: string };
export function PracticeReview(scope: Scope) {
  const [open, toggle] = useState(false);
  const [days, set] = useState<7 | 14 | 30>(14);
  return (
    <section className="my-5 space-y-4 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Practice review</h2>
          <p className="text-sm text-muted-foreground">
            Review coverage, dates and outstanding disclosure across open matters.
          </p>
        </div>
        <Button variant="outline" aria-expanded={open} onClick={() => toggle(!open)}>
          {open ? "Close review" : "Review matters"}
        </Button>
      </div>
      {open && (
        <>
          <label>
            Look ahead including today{" "}
            <select
              className="select-field"
              value={days}
              onChange={(e) => set(Number(e.target.value) as typeof days)}
            >
              {[7, 14, 30].map((n) => (
                <option key={n} value={n}>
                  {n} days
                </option>
              ))}
            </select>
          </label>
          <Review key={days} {...scope} days={days} />
        </>
      )}
    </section>
  );
}
const groups = ["Past due", "Check outcome", "Coverage", "Upcoming", "Planning"];
function Review(data: Scope & { days: 7 | 14 | 30 }) {
  const load = useServerFn(loadPracticeReview);
  const { zone, firmId } = data;
  const query = useQuery({
    queryKey: ["firm", firmId, "task-workspace", "review", data],
    queryFn: ({ signal }) => load({ data, signal }),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const [group, filter] = useState(""),
    [search, find] = useState(""),
    [person, select] = useState("");
  const [offset, page] = useState(0);
  const [message, say] = useState("");
  const job = useRef<AbortController | null>(null);
  const [busy, lock] = useState(false);
  useEffect(() => () => job.current?.abort(), []);
  if (query.isError)
    return (
      <p role="alert">
        Review unavailable. Check access and the limit of 1,000 records per register.{" "}
        <Button onClick={() => query.refetch()}>Retry</Button>
      </p>
    );
  if (query.isPending || query.isFetching) return <p role="status">Checking open matters…</p>;
  const report = query.data;
  const loads = workload(report.boards, report.members, report.now, report.through, zone);
  const base = report.boards.filter(
    (b) =>
      (!person ||
        (person === "none" ? !report.members.some((m) => m.id === b.owner) : person === b.owner)) &&
      [b.title, b.reference, b.lawyer, ...b.findings.map((f) => f.label)].some((v) =>
        v?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  const matches = base.filter((b) => !group || b.findings.some((f) => f.group === group));
  const visible = matches.slice(offset, offset + 10);
  async function exportReview() {
    if (job.current) return;
    const controller = new AbortController();
    job.current = controller;
    lock(true);
    say("");
    try {
      const fresh = await load({ data, signal: controller.signal });
      controller.signal.throwIfAborted();
      if (
        JSON.stringify(fresh.boards) !== JSON.stringify(report.boards) ||
        fresh.today !== report.today
      ) {
        say("The review changed. Check the refreshed matters before exporting.");
        void query.refetch();
        return;
      }
      const csv = handover(matches, zone, report.now);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
      );
      link.download = "practice-review-" + report.today + ".csv";
      try {
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }
      say("Download requested. Keep the handover confidential.");
    } catch {
      if (!controller.signal.aborted) {
        say("Export stopped. Recheck your access.");
        void query.refetch();
      }
    } finally {
      job.current = null;
      lock(false);
    }
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <p className="text-sm">
        Checked {wallInput(report.now, zone).replace("T", " ")} · {zone} · Through {report.through}{" "}
        · {report.boards.length} accessible open matters
      </p>
      <details className="rounded-md border p-3">
        <summary className="cursor-pointer font-semibold">Team workload and coverage</summary>
        <p className="my-2 text-sm">
          All visible open matters, before filters. Matter responsibility and task assignment are
          counted separately. Due soon includes remaining deadlines through {report.through}.
        </p>
        <div className="overflow-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {[
                  "Member",
                  "Responsible matters",
                  "Open tasks",
                  "Past due",
                  "Due soon",
                  "No deadline",
                ].map((h) => (
                  <th key={h} className="p-2">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loads.map((m) => (
                <tr key={m.id} className="border-t">
                  {[m.name, m.matters, m.open, m.late, m.soon, m.undated].map((v, i) => (
                    <td key={i} className="p-2">
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="field max-w-xs"
          type="search"
          aria-label="Search practice review"
          placeholder="Matter, reference or review item"
          value={search}
          onChange={(e) => {
            find(e.target.value);
            page(0);
          }}
        />
        <select
          className="select-field"
          aria-label="Responsible lawyer"
          value={person}
          onChange={(e) => {
            select(e.target.value);
            page(0);
          }}
        >
          <option value="">All responsible members</option>
          <option value="none">Unassigned or unavailable</option>
          {report.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} · {report.boards.filter((b) => b.owner === m.id).length} matters
            </option>
          ))}
        </select>
        <Button
          variant="outline"
          onClick={() => {
            page(0);
            say("");
            void query.refetch();
          }}
        >
          Refresh review
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {["", ...groups].map((g) => (
          <button
            type="button"
            key={g}
            aria-pressed={group === g}
            className="rounded-md border p-3 text-left aria-pressed:border-primary aria-pressed:bg-muted"
            onClick={() => {
              filter(g);
              page(0);
            }}
          >
            <span className="text-sm">{g || "All matters"}</span>
            <strong className="block text-xl">
              {base.filter((b) => !g || b.findings.some((f) => f.group === g)).length}
            </strong>
          </button>
        ))}
      </div>
      <p className="text-sm">
        Counts are matters and can overlap. Check outcome covers scheduled events whose start time
        has passed, including events in progress. Internal review dates do not determine legal
        deadlines.
      </p>
      <Button
        variant="outline"
        disabled={!matches.some((b) => b.findings.length)}
        onClick={exportReview}
      >
        Export all findings for matching matters
      </Button>
      <p role="status">{busy ? "Rechecking records…" : message}</p>
      {!matches.length && <p>No matching matters.</p>}
      {visible.map((board) => (
        <details className="rounded-md border p-3" key={board.id}>
          <summary className="cursor-pointer break-words">
            <strong>
              {board.reference} {board.title}
            </strong>{" "}
            · {board.lawyer} · {board.work.length} open tasks · {board.findings.length} findings
            {board.findings[0] && (
              <span className="mt-1 block text-sm">
                {board.findings[0].group} · {board.findings[0].label}
              </span>
            )}
          </summary>
          {board.findings.map((f, i) => (
            <div key={i} className="grid gap-1 border-b py-2 text-sm md:grid-cols-[8rem_10rem_1fr]">
              <strong>{f.group}</strong>
              <span>{f.when.replace("T", " ") || "No date"}</span>
              <span className="break-words">{f.label}</span>
            </div>
          ))}
          {!board.findings.length && <p>No items flagged by these checks.</p>}
          <Actions loads={loads} board={board} data={data} members={report.members} notify={say} />
        </details>
      ))}
      <ProfilePages
        label="Matters"
        size={10}
        offset={offset}
        total={matches.length}
        shown={visible.length}
        change={page}
      />
    </fieldset>
  );
}
function Actions({
  loads,
  board,
  data,
  members,
  notify,
}: {
  loads: ReturnType<typeof workload>;
  board: Board;
  data: Scope & { days: 7 | 14 | 30 };
  members: Member[];
  notify: (text: string) => void;
}) {
  const [titles, set] = useState<string[] | null>(null);
  const [due, date] = useState(""),
    [who, assign] = useState("");
  const [message, say] = useState(""),
    [busy, lock] = useState(false);
  const target = loads.find((m) => m.id === who);
  const pending = useRef(false);
  const load = useServerFn(loadPracticeReview),
    create = useServerFn(createFirmTasksBatch);
  const client = useQueryClient();
  const { firmId, zone } = data;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function submit() {
    if (!titles || !who || pending.current) return;
    let tasks;
    try {
      tasks = plan(board, titles, due, zone, Date.now());
    } catch (e) {
      say((e as Error).message);
      return;
    }
    pending.current = true;
    lock(true);
    say("");
    let sent = false;
    try {
      const fresh = await load({ data });
      if (!mounted.current) return;
      if (
        JSON.stringify(fresh.boards.find((b) => b.id === board.id)) !== JSON.stringify(board) ||
        !fresh.members.some((m) => m.id === who)
      ) {
        notify("Matter or assignment changed. Review the refreshed records before continuing.");
        void client.invalidateQueries({ queryKey: ["firm", firmId, "task-workspace", "review"] });
        return;
      }
      sent = true;
      const result = await create({ data: { firmId, matterId: board.id, assigneeId: who, tasks } });
      notify(
        "Created " + result.created + " follow-up task" + (result.created === 1 ? "" : "s") + ".",
      );
      for (const key of ["task-workspace", "calendar-task-deadlines", "dashboard"])
        void client.invalidateQueries({ queryKey: ["firm", firmId, key] });
      void client.invalidateQueries({ queryKey: ["crm", firmId] });
    } catch {
      notify(
        sent
          ? "Save could not be confirmed. Check the task queue before retrying."
          : "Could not verify the current matter. Refresh before retrying.",
      );
      void client.invalidateQueries({ queryKey: ["firm", firmId, "task-workspace"] });
    } finally {
      pending.current = false;
      lock(false);
    }
  }
  if (!titles)
    return (
      <Button
        className="mt-3"
        variant="outline"
        onClick={() => {
          const suggestions = proposals(board);
          set(suggestions.length ? suggestions.slice(0, 50) : [""]);
          say("");
        }}
      >
        Prepare follow-ups
      </Button>
    );
  return (
    <fieldset className="mt-4 space-y-3" disabled={busy}>
      <p>
        Review the suggested tasks. Set a shared internal due time and check the original dates
        separately. At most 50 tasks per batch. Changing filters or refreshing clears this draft.
      </p>
      {titles.map((t, i) => (
        <div key={i} className="flex gap-2">
          <input
            className="field flex-1"
            aria-label={"Follow-up " + (i + 1)}
            value={t}
            maxLength={200}
            onChange={(e) => set(titles.map((v, j) => (i === j ? e.target.value : v)))}
          />
          <Button variant="ghost" onClick={() => set(titles.filter((_, j) => j !== i))}>
            Remove
          </Button>
        </div>
      ))}
      <Button variant="outline" disabled={titles.length >= 50} onClick={() => set([...titles, ""])}>
        Add another
      </Button>
      <label className="block">
        Assign to
        <select className="select-field" value={who} onChange={(e) => assign(e.target.value)}>
          <option value="">Choose an active member</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        Review due in {zone}
        <input
          className="field"
          type="datetime-local"
          value={due}
          onChange={(e) => date(e.target.value)}
        />
      </label>
      {target && (
        <p className="notice-band">
          {target.name} has {target.open} visible open tasks, including {target.late} past due.{" "}
          {due && (
            <>
              Due on {due.slice(0, 10)} after assignment ·{" "}
              {(target.dates.get(due.slice(0, 10)) ?? 0) + titles.length} pending deadlines
              including this batch.
            </>
          )}
        </p>
      )}
      <p role="status">{message}</p>
      <Button disabled={!titles.length || !who || !due} onClick={submit}>
        {busy
          ? "Checking and saving…"
          : "Create " + titles.length + (titles.length === 1 ? " task" : " tasks")}
      </Button>
      <Button variant="ghost" onClick={() => set(null)}>
        Cancel
      </Button>
    </fieldset>
  );
}
