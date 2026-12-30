import { dateKeyAt } from "../scheduling";
export type WorkRow = { id: string; title: string; due_at: string | null };
export type DateRow = { id: string; title: string; starts_at: string; ends_at: string | null };
export type Source = {
  kind: "Task" | "Event" | "Document";
  day?: string;
  target: string;
  content: string;
};
export type Flag = { action?: string; text: string; refs: string[] };
export function reconcileDay(
  tasks: WorkRow[],
  events: DateRow[],
  zone: string,
  now: Date,
  complete: boolean,
) {
  const flags: Flag[] = [];
  const records: Source[] = [];
  const instant = (s: string) =>
    new Date(s).toLocaleString("en-AU", {
      timeZone: zone,
      dateStyle: "medium",
      timeStyle: "short",
    });
  const add = (row: Source) => {
    records.push(row);
    return "S" + records.length;
  };
  const times = tasks.map((t) => {
    const due = t.due_at ? Date.parse(t.due_at) : null;
    const label =
      due === null
        ? "Undated"
        : due < +now
          ? "Overdue"
          : dateKeyAt(due, zone) === dateKeyAt(now, zone)
            ? "Due today"
            : "Upcoming";
    const ref = add({
      kind: "Task",
      target: t.id,
      ...(due === null ? {} : { day: dateKeyAt(due, zone) }),
      content: label + " open task · " + t.title + (t.due_at ? " · " + instant(t.due_at) : ""),
    });
    return { ref, due };
  });
  const calendar = events.map((e) => ({
    start: Date.parse(e.starts_at),
    end: e.ends_at ? Date.parse(e.ends_at) : null,
    ref: add({
      kind: "Event",
      target: e.id,
      day: dateKeyAt(e.starts_at, zone),
      content:
        "Scheduled event · " +
        e.title +
        " · " +
        instant(e.starts_at) +
        (e.ends_at ? " until " + instant(e.ends_at) : ""),
    }),
  }));
  for (const [i, e] of calendar.entries()) {
    if (e.start < +now && (e.end ?? e.start) < +now)
      flags.push({
        action: "Confirm the past listing outcome and update the calendar",
        text: "Past event still scheduled. Confirm its outcome.",
        refs: [e.ref],
      });
    if (e.start >= +now && complete && !times.some((t) => t.due !== null && t.due <= e.start))
      flags.push({
        action: "Verify preparation deadlines against the next event",
        text: "No visible open task has a deadline on or before this event. Check preparation.",
        refs: [e.ref, ...times.map((t) => t.ref)],
      });
    for (const other of calendar.slice(i + 1)) {
      if (
        e.start === other.start ||
        (e.end !== null && other.end !== null && other.start < e.end && e.start < other.end)
      )
        flags.push({
          action: "Check attendance arrangements for overlapping events",
          text: "Scheduled events overlap. Check attendance and availability.",
          refs: [e.ref, other.ref],
        });
    }
    for (const t of times) {
      if (t.due !== null && t.due >= e.start && t.due < (e.end ?? e.start + 1))
        flags.push({
          action: "Resolve the task deadline and event timing clash",
          text: "Task deadline falls during a scheduled event.",
          refs: [t.ref, e.ref],
        });
    }
  }
  return { records, flags };
}

type DashboardRow = {
  matter_id: string | null;
  matter_title: string | null;
  matter_reference: string | null;
};
export type DailyScope = {
  tasks: DashboardRow[];
  pastCourtDates: DashboardRow[];
  mattersWithoutNextAction: { id: string; reference: string | null; title: string }[];
};
export function dailyChoices(scope: DailyScope) {
  const grouped = new Map<string, { name: string; reasons: Set<string> }>();
  function add(id: string | null, title: string | null, reference: string | null, reason: string) {
    if (!id || !title) return;
    const row = grouped.get(id) ?? {
      name: [reference, title].filter(Boolean).join(" · "),
      reasons: new Set<string>(),
    };
    row.reasons.add(reason);
    grouped.set(id, row);
  }
  for (const e of scope.pastCourtDates)
    add(e.matter_id, e.matter_title, e.matter_reference, "court review");
  for (const t of scope.tasks) add(t.matter_id, t.matter_title, t.matter_reference, "open task");
  for (const m of scope.mattersWithoutNextAction) add(m.id, m.title, m.reference, "no next action");
  return [...grouped].map(([id, g]) => ({ id, name: g.name, reasons: [...g.reasons].join(" · ") }));
}

// A shared calendar date is a lead, never proof of a legal obligation.
export function sharedDates(records: Source[], passages: string[]) {
  const flags: Flag[] = [];
  const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
  function keys(text: string) {
    const found = new Set<string>();
    for (const m of text.matchAll(
      /\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\s+(\d{4})\b/gi,
    )) {
      found.add(
        [m[3], months.indexOf(m[2]!.slice(0, 3).toLowerCase()) + 1, Number(m[1])].join("-"),
      );
    }
    for (const m of text.matchAll(/\b(\d{4})-(\d\d)-(\d\d)\b/g))
      found.add([m[1], Number(m[2]), Number(m[3])].join("-"));
    return found;
  }
  function refs(text: string) {
    return new Set(
      text
        .normalize("NFKC")
        .toUpperCase()
        .replace(/[–—‑]/g, "-")
        .match(/\b[A-Z]{2,10}[-/]\d{3,}(?:[-/]\d+)*\b/g) ?? [],
    );
  }
  passages.forEach((passage, i) => {
    const ids = refs(passage);
    const dates = keys(passage);
    records.forEach((record, j) => {
      if ([...refs(record.content)].some((id) => ids.has(id))) {
        const changed =
          /\b(?:adjourned|superseded|rescheduled|vacated|cancelled|amended|extended)\b/i.test(
            passage,
          );
        flags.push({
          action: changed
            ? "Check whether a later notice changes the operative dates"
            : "Reconcile the record reference with the source document",
          text: changed
            ? "A matching reference appears in an excerpt mentioning a change. Check which notice applies."
            : "Shared reference. Confirm both records concern the same obligation.",
          refs: ["S" + (j + 1), "S" + (records.length + i + 1)],
        });
      }
      if (record.day && dates.has(record.day.split("-").map(Number).join("-")))
        flags.push({
          action: "Verify the shared date against the original document",
          text: "The document mentions this calendar date. Verify the connection and time against the original.",
          refs: ["S" + (j + 1), "S" + (records.length + i + 1)],
        });
    });
  });
  return flags;
}

export function reviewSteps(flags: Flag[]) {
  const actions = [...new Set(flags.flatMap((f) => (f.action ? [f.action] : [])))];
  if (!actions.length) return undefined;
  return [...actions.slice(0, 4), "Record the verified outcome and remaining follow-ups"];
}
