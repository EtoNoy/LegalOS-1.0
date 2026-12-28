import type { Database } from "@/integrations/supabase/types";
type Tables = Database["public"]["Tables"];
type Matter = Pick<
  Tables["matters"]["Row"],
  | "title"
  | "reference"
  | "status"
  | "court"
  | "practice_area"
  | "charges"
  | "bail_status"
  | "disclosure_status"
  | "opened_on"
>;
type EventRow = Tables["matter_events"]["Row"];
const date = (value: string) =>
  new Date(value).toLocaleString("en-AU", {
    timeZone: "Australia/Sydney",
    dateStyle: "medium",
    timeStyle: "short",
  });
const clean = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
export function makeBrief(
  now: string,
  m: Matter,
  tasks: Pick<Tables["tasks"]["Row"], "title" | "due_at">[],
  taskCount: number,
  events: Pick<EventRow, "title" | "starts_at" | "location" | "court">[],
  docs: Pick<Tables["documents"]["Row"], "name" | "category" | "current_version_id">[],
  docCount: number,
  past: Pick<EventRow, "title" | "starts_at" | "status" | "outcome">[],
) {
  const next = events[0];
  const due = tasks[0]?.due_at;
  const summary = [
    m.title + " · " + m.status.replaceAll("_", " "),
    next
      ? "Next listing or event — " + next.title + " · " + date(next.starts_at)
      : "No future scheduled event recorded",
    taskCount + " open tasks · " + docCount + " active documents",
    due
      ? (Date.parse(due) < Date.parse(now) ? "Overdue — " : "Earliest due — ") +
        tasks[0]?.title +
        " · " +
        date(due)
      : taskCount
        ? "No task due dates recorded"
        : "",
  ]
    .filter(Boolean)
    .map(clean)
    .join("\n");
  const sections = [
    {
      title: "Matter record",
      items: [
        m.reference && "Reference — " + m.reference,
        m.opened_on && "Opened — " + m.opened_on,
        m.practice_area,
        m.court && "Court — " + m.court,
        m.charges && "Charges — " + m.charges,
        m.bail_status && "Bail — " + m.bail_status,
        m.disclosure_status && "Disclosure — " + m.disclosure_status,
      ].filter((s): s is string => !!s),
    },
    {
      title: "Recent events · latest 5",
      items: past.map((e) =>
        [date(e.starts_at), e.title, e.status, e.outcome].filter(Boolean).join(" · "),
      ),
    },
    {
      title: "Scheduled events · next 10",
      items: events.map((e) =>
        [date(e.starts_at), e.title, e.court, e.location].filter(Boolean).join(" · "),
      ),
    },
    {
      title: "Open tasks · first 10 by due date",
      items: tasks.map(
        (t) =>
          (t.due_at
            ? (Date.parse(t.due_at) < Date.parse(now) ? "Overdue · " : "") + date(t.due_at)
            : "Undated") +
          " · " +
          t.title,
      ),
    },
    {
      title: "Document register · latest 10",
      items: docs.map((d) =>
        [
          d.name,
          d.category,
          d.current_version_id ? "Version " + d.current_version_id : "Register only",
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    },
  ];
  const stamp =
    "Private draft · " + date(now) + " Sydney time · Verify against the matter records before use.";
  return {
    summary,
    stamp,
    report: [
      "Matter briefing",
      stamp,
      summary,
      ...sections.map(
        (s) =>
          s.title +
          "\n" +
          (s.items.length ? s.items.map((i) => "• " + clean(i)).join("\n") : "None recorded"),
      ),
    ].join("\n\n"),
  };
}
