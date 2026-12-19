import { Temporal } from "@js-temporal/polyfill";
import { dateKeyAt, deadlineInstant, wallInput } from "./scheduling";
import { buildCrmCsv } from "./crm-utils";
type Matter = {
  id: string;
  title: string;
  reference: string | null;
  responsible_user_id: string | null;
};
type RecordBase = { id: string; matter_id: string | null; title: string };
type Task = RecordBase & { due_at: string | null; assignee_id: string | null };
type Event = RecordBase & { kind: string; starts_at: string };
type Request = RecordBase & { due_on: string | null; status: string };
export type Member = { id: string; name: string };
export type Finding = {
  group: "Past due" | "Check outcome" | "Upcoming" | "Coverage" | "Planning";
  label: string;
  when: string;
  action: string;
};
export function review(
  matters: Matter[],
  tasks: Task[],
  events: Event[],
  requests: Request[],
  members: Member[],
  zone: string,
  now: string,
  days: number,
) {
  const today = dateKeyAt(now, zone);
  const through = Temporal.PlainDate.from(today)
    .add({ days: days - 1 })
    .toString();
  const active = new Map(members.map((m) => [m.id, m.name]));
  const boards = matters.map((m) => {
    const findings: Finding[] = [];
    const work = tasks.filter((t) => t.matter_id === m.id);
    const owner = m.responsible_user_id;
    if (!owner || !active.has(owner))
      findings.push({
        group: "Coverage",
        label: owner ? "Responsible lawyer unavailable" : "No responsible lawyer",
        when: "",
        action: "Confirm responsibility for this matter",
      });
    if (!work.length)
      findings.push({
        group: "Planning",
        label: "No open tasks",
        when: "",
        action: "Review file and record the next action",
      });
    for (const t of work) {
      const when = wallInput(t.due_at, zone);
      if (!t.assignee_id || !active.has(t.assignee_id))
        findings.push({
          group: "Coverage",
          label: "Check task assignment · " + t.title,
          when,
          action: "",
        });
      if (t.due_at && Date.parse(t.due_at) < Date.parse(now))
        findings.push({ group: "Past due", label: "Task · " + t.title, when, action: "" });
      else if (!t.due_at)
        findings.push({
          group: "Planning",
          label: "Undated task · " + t.title,
          when: "",
          action: "",
        });
      else if (when.slice(0, 10) <= through)
        findings.push({ group: "Upcoming", label: "Task · " + t.title, when, action: "" });
    }
    for (const e of events.filter((e) => e.matter_id === m.id)) {
      const when = wallInput(e.starts_at, zone);
      if (when.slice(0, 10) > through) continue;
      const past = Date.parse(e.starts_at) < Date.parse(now);
      const label = e.kind.replaceAll("_", " ") + " · " + e.title;
      findings.push({
        group: past ? "Check outcome" : "Upcoming",
        label,
        when,
        action:
          (past ? "Check outcome and update calendar" : "Confirm preparation and coverage") +
          " · " +
          when.slice(0, 10) +
          " · " +
          e.title,
      });
    }
    for (const r of requests.filter((r) => r.matter_id === m.id)) {
      if (r.due_on && r.due_on > through) continue;
      findings.push({
        group: !r.due_on ? "Planning" : r.due_on < today ? "Past due" : "Upcoming",
        label: "Disclosure · " + r.status.replaceAll("_", " ") + " · " + r.title,
        when: r.due_on ?? "",
        action: "Follow up disclosure · " + r.title,
      });
    }
    const priority = (f: Finding) =>
      ["Past due", "Check outcome", "Coverage", "Upcoming", "Planning"].indexOf(f.group);
    findings.sort(
      (a, b) =>
        priority(a) - priority(b) || a.when.localeCompare(b.when) || a.label.localeCompare(b.label),
    );
    return {
      id: m.id,
      title: m.title,
      reference: m.reference,
      owner,
      lawyer: owner ? (active.get(owner) ?? "Unavailable") : "Unassigned",
      work,
      findings,
      rank: findings.length ? priority(findings[0]!) : 5,
    };
  });
  return {
    today,
    through,
    boards: boards.sort(
      (a, b) =>
        a.rank - b.rank || b.findings.length - a.findings.length || a.id.localeCompare(b.id),
    ),
  };
}
export type Board = ReturnType<typeof review>["boards"][number];
export function proposals(board: Board) {
  const normal = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const seen = new Set(board.work.map((t) => normal(t.title)));
  return board.findings.flatMap((f) => {
    const title = f.action.slice(0, 200).trim();
    if (!title || seen.has(normal(title))) return [];
    seen.add(normal(title));
    return [title];
  });
}
export function plan(board: Board, titles: string[], due: string, zone: string, now: number) {
  const dueAt = deadlineInstant(due, zone);
  if (!dueAt || Date.parse(dueAt) <= now) throw Error("Choose a future review time.");
  if (!titles.length || titles.length > 50) throw Error("Choose between one and 50 follow-ups.");
  const seen = new Set(board.work.map((t) => t.title.trim().toLowerCase().replace(/\s+/g, " ")));
  return titles.map((raw) => {
    const title = raw.trim(),
      key = title.toLowerCase().replace(/\s+/g, " ");
    if (!title || title.length > 200 || seen.has(key))
      throw Error("Use distinct titles that differ from open tasks.");
    seen.add(key);
    return { title, dueAt };
  });
}
export function handover(boards: Board[], zone: string, at: string) {
  return buildCrmCsv(
    [
      "Reviewed at",
      "Zone",
      "Reference",
      "Matter",
      "Responsible",
      "Review",
      "Date or local time",
      "Item",
    ],
    boards.flatMap((b) =>
      b.findings.map((f) => [at, zone, b.reference, b.title, b.lawyer, f.group, f.when, f.label]),
    ),
  );
}

export function workload(
  boards: Board[],
  members: Member[],
  now: string,
  through: string,
  zone: string,
) {
  const buckets = new Map(
    [...members, { id: "none", name: "Unassigned or unavailable" }].map((m) => [
      m.id,
      { ...m, matters: 0, open: 0, late: 0, soon: 0, undated: 0, dates: new Map<string, number>() },
    ]),
  );
  const bucket = (id: string | null) => buckets.get(id ?? "none") ?? buckets.get("none")!;
  for (const board of boards) {
    bucket(board.owner).matters++;
    for (const task of board.work) {
      const row = bucket(task.assignee_id);
      row.open++;
      if (!task.due_at) {
        row.undated++;
        continue;
      }
      if (Date.parse(task.due_at) < Date.parse(now)) {
        row.late++;
        continue;
      }
      const day = dateKeyAt(task.due_at, zone);
      row.dates.set(day, (row.dates.get(day) ?? 0) + 1);
      if (day <= through) row.soon++;
    }
  }
  return Array.from(buckets.values()).sort(
    (a, b) => b.late - a.late || b.soon - a.soon || b.open - a.open,
  );
}
