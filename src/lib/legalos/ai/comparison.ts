import type { RetrievedMatterPassage } from "./contracts";

type Entry = {
  sourceId: string;
  documentId: string;
  value: string;
  normalized: string;
  quote: string;
};
type Kind = "times" | "totals" | "due dates" | "issue dates";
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
  const timeline: { day: number; minutes: number; sourceId: string; quote: string }[] = [];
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
          minutes: kind === "times" ? Number(normalized) : -1,
          sourceId: source.sourceId,
          quote,
        });
      group.entries.push({
        sourceId: source.sourceId,
        documentId: source.documentId,
        value,
        normalized,
        quote,
      });
      groups.set(key, group);
    }

    const events = content.matchAll(
      /\b(interview|hearing|meeting|trial)\s+(?:began|started|commenced)\s+at\s+([01]?\d|2[0-3])[:.]([0-5]\d)\s*(am|pm)?\s+on\s+(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?\b/gi,
    );
    for (const match of events) {
      const [, event, hour, minute, meridiem, day, month, year] = match;
      const date = dateKey(day!, month!, year);
      if (!date || (meridiem && (!Number(hour) || Number(hour) > 12))) continue;
      const h = meridiem
        ? (Number(hour) % 12) + (meridiem.toLowerCase() === "pm" ? 12 : 0)
        : Number(hour);
      add(
        "times",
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
  return { comparisons, timeline: timeline.map(({ sourceId, quote }) => ({ sourceId, quote })) };
}

// Only called after dateKey validates the calendar date. No local timezone conversion.
function stamp(day: string, month: string, year: string) {
  return (
    Number(year) * 10000 +
    (months.findIndex((name) => name.toLowerCase() === month.toLowerCase()) + 1) * 100 +
    Number(day)
  );
}
