import type { RetrievedMatterPassage } from "./contracts";

type Entry = {
  sourceId: string;
  documentId: string;
  value: string;
  normalized: string;
  order: number;
  quote: string;
};
type Kind = "times" | "end times" | "totals" | "due dates" | "issue dates";
type Group = { kind: Kind; label: string; entries: Entry[] };

const months =
  "January February March April May June July August September October November December".split(
    " ",
  );
function dateKey(day: string, month: string, year?: string) {
  const index = months.findIndex((name) => name.toLowerCase() === month.toLowerCase());
  // Leap day without a year remains possible. Never equate an unspecified year with a dated one.
  const date = new Date(Date.UTC(Number(year ?? 2000), index, Number(day)));
  if (index < 0 || date.getUTCMonth() !== index) return null;
  return Number(day) + " " + months[index] + (year ? " " + year : " (year unspecified)");
}

// Surface potential discrepancies. Explicit anchors prevent comparing unrelated amounts or dates.
export function compareSources(passages: RetrievedMatterPassage[]) {
  return analyseSources(passages).comparisons;
}

export function analyseSources(passages: RetrievedMatterPassage[]) {
  const timeline: {
    day: number;
    minutes: number;
    sourceId: string;
    quote: string;
    key: string;
    normalized: string;
  }[] = [];
  const groups = new Map<string, Group>();
  for (const { source, content } of passages) {
    function add(
      kind: Kind,
      label: string,
      value: string,
      normalized: string,
      quote: string,
      dayStamp?: number,
    ) {
      const key = kind + "/" + label;
      const group = groups.get(key) ?? { kind, label, entries: [] as Entry[] };
      if (
        group.entries.some(
          (row) => row.documentId === source.documentId && row.normalized === normalized,
        )
      )
        return;
      if (dayStamp !== undefined)
        timeline.push({
          day: dayStamp,
          minutes: kind.endsWith("times") ? Number(normalized) : -1,
          key,
          normalized,
          sourceId: source.sourceId,
          quote,
        });
      group.entries.push({
        sourceId: source.sourceId,
        documentId: source.documentId,
        value,
        normalized,
        order: kind.endsWith("times") ? Number(normalized) : (dayStamp ?? 0),
        quote,
      });
      groups.set(key, group);
    }

    const events = content.matchAll(
      /\b(interview|hearing|meeting|trial)\s+(began|started|commenced|ended|finished|concluded)\s+at\s+([01]?\d|2[0-3])[:.]([0-5]\d)\s*(am|pm)?\s+on\s+(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?\b/gi,
    );
    for (const match of events) {
      const [, event, action, hour, minute, meridiem, day, month, year] = match;
      const date = dateKey(day!, month!, year);
      if (!date || (meridiem && (!Number(hour) || Number(hour) > 12))) continue;
      const h = meridiem
        ? (Number(hour) % 12) + (meridiem.toLowerCase() === "pm" ? 12 : 0)
        : Number(hour);
      add(
        /^(ended|finished|concluded)$/i.test(action!) ? "end times" : "times",
        event!.toLowerCase() + " · " + date,
        hour + ":" + minute + (meridiem ? " " + meridiem : ""),
        String(h * 60 + Number(minute)),
        match[0],
        year ? stamp(day!, month!, year) : undefined,
      );
    }

    const amounts = content.matchAll(
      /\binvoice\s+#?([a-z0-9-]{1,30})\s+(?:total(?:led|s)?|amount)\s*(?:was|is|:)?\s*(AUD\s*\$?|A\$|\$)\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?)(?![\d\w]|[.,]\d)/gi,
    );
    for (const match of amounts) {
      const [, reference, unit, amount] = match;
      if (!/\d/.test(reference!)) continue;
      const [dollars, cents = "00"] = amount!.replaceAll(",", "").split(".");
      const currency = unit === "$" ? "$ (currency unspecified)" : "AUD";
      add(
        "totals",
        "Invoice " + reference!.toUpperCase() + " · " + currency,
        unit + amount!,
        dollars!.replace(/^0+(?=\d)/, "") + "." + cents,
        match[0],
      );
    }
    const deadlines = content.matchAll(
      /\binvoice\s+#?([a-z0-9-]{1,30})\s+(?:(?:is|was)\s+)?(due|issued)\s+(?:on\s+)?(\d{1,2})\s+([a-z]+)\s+(\d{4})\b/gi,
    );
    for (const match of deadlines) {
      const [, reference, action, day, month, year] = match;
      const date = dateKey(day!, month!, year);
      if (date && /\d/.test(reference!))
        add(
          action!.toLowerCase() === "issued" ? "issue dates" : "due dates",
          "Invoice " + reference!.toUpperCase(),
          date,
          date,
          match[0],
          stamp(day!, month!, year!),
        );
    }
  }
  const sequenceIssues = [];
  for (const group of groups.values()) {
    const event = group.kind === "end times";
    if (!event && group.kind !== "due dates") continue;
    if (event && group.label.endsWith("(year unspecified)")) continue;
    const start = groups.get((event ? "times" : "issue dates") + "/" + group.label);
    if (!start) continue;
    // Flag one representative inversion per anchor, even when accounts disagree.
    const latest = start.entries.reduce((a, b) => (a.order > b.order ? a : b));
    const earliest = group.entries.reduce((a, b) => (a.order < b.order ? a : b));
    if (earliest.order < latest.order)
      sequenceIssues.push({
        label: group.label,
        reason: event ? "End time precedes start time" : "Due date precedes issue date",
        entries: [latest, earliest].map(({ sourceId, quote }) => ({ sourceId, quote })),
      });
  }
  const comparisons = [...groups.values()]
    .flatMap(({ kind, label, entries }) => {
      const withinDocument = new Set(entries.map((row) => row.documentId)).size === 1;
      const conflict = new Set(entries.map((row) => row.normalized)).size > 1;
      if (withinDocument && (!conflict || label.endsWith("(year unspecified)"))) return [];
      return [
        {
          kind,
          label,
          conflict,
          withinDocument,
          entries: entries.map(({ sourceId, value, quote }) => ({ sourceId, value, quote })),
        },
      ];
    })
    .sort((a, b) => Number(b.conflict) - Number(a.conflict));
  timeline.sort((a, b) => a.day - b.day || a.minutes - b.minutes);
  const reconciled = new Map<
    string,
    { sourceId: string; quote: string; support: string[]; disputed: boolean }
  >();
  for (const { key, normalized, sourceId, quote } of timeline) {
    const id = key + "/" + normalized;
    const record = reconciled.get(id);
    if (record) {
      record.support.push(sourceId);
      continue;
    }
    const disputed = groups.get(key)!.entries.some((e) => e.normalized !== normalized);
    reconciled.set(id, { sourceId, quote, support: [], disputed });
  }
  return { comparisons, sequenceIssues, timeline: [...reconciled.values()] };
}

// Only called after dateKey validates the calendar date. No local timezone conversion.
function stamp(day: string, month: string, year: string) {
  return (
    Number(year) * 10000 +
    (months.findIndex((name) => name.toLowerCase() === month.toLowerCase()) + 1) * 100 +
    Number(day)
  );
}
