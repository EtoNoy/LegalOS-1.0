import type { RetrievedMatterPassage } from "./contracts";

type Entry = {
  sourceId: string;
  documentId: string;
  value: string;
  normalized: string;
  order: number;
  quote: string;
};
type Kind =
  | "locations"
  | "attendance"
  | "interview dates"
  | "times"
  | "end times"
  | "totals"
  | "due dates"
  | "issue dates"
  | "payment dates"
  | "dispatch dates"
  | "receipt dates"
  | "collection dates"
  | "submission dates"
  | "analysis dates";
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

type Subject = "event" | "attendance" | "total" | "due" | "issued";

function qualifiedAfter(after: string, subject: Subject) {
  // Look only at the immediate qualification. A disputed due date must
  // not suppress a separately stated total on the same invoice.
  const next = after
    .replace(/^[ \t]*[.!]?\s*/, "")
    .slice(0, 180)
    .replace(/\s+/g, " ");
  const qualifier =
    /^(?:unconfirmed|unverified|disputed|provisional|uncertain|tentative|not (?:yet )?(?:confirmed|verified)|subject to (?:approval|confirmation|verification|review|change))\b/i;
  const marker = qualifier.exec(next.replace(/^\(\s*/, ""));
  if (marker && /^\s*(?:[.)!]|$)/.test(marker.input.slice(marker[0].length))) return true;
  const statement =
    /^(this|that|the|it)(?: (attendance|absence|presence|amount|figure|total|date|time|start time|end time|location|payment date|dispatch date|receipt date|collection date|submission date|analysis date|due date|issue date|claim|statement|information))? (?:is|was|remains|has been|has(?= (?:not|never) )) (.+)$/i.exec(
      next,
    );
  if (!statement) return false;
  const status = statement[3]!.replace(/^(?:not|never) (?:yet )?been /i, "not ");
  if (!qualifier.test(status)) return false;
  switch (statement[2]?.toLowerCase()) {
    case "attendance":
    case "absence":
    case "presence":
      return subject === "attendance";
    case "amount":
    case "figure":
    case "total":
      return subject === "total";
    case "date":
      return subject === "due" || subject === "issued" || subject === "event";
    case "due date":
      return subject === "due";
    case "issue date":
      return subject === "issued";
    default:
      return true;
  }
}

// Keep the source match intact for citations. Reject embedded claims before
// grouping so they cannot add apparent support, conflicts or chronology entries.
// A single line break may wrap a qualifier such as "unclear whether".
function isDirectStatement(content: string, match: RegExpExecArray, subject?: Subject) {
  // Attendance includes its leading delimiter. Keep it in the prefix,
  // including blank lines, for the same boundary checks as other claims.
  const offset = subject === "attendance" ? match[0].search(/[\p{Lu}]/u) : 0;
  const before = content.slice(0, match.index + offset);
  const after = content.slice(match.index + match[0].length);
  if (
    !/(?:^|[.!?]|\n[ \t]*\r?\n)\s*(?:the\s+)?$/i.test(before) ||
    !/^[ \t]*(?:\s*$|[.!](?=\s|$)|\r?\n[ \t]*\r?\n)/.test(after)
  )
    return false;
  subject ??= "event";
  if (
    /(?:^|[.!?\n])\s*(?:unconfirmed|unverified|disputed|provisional|uncertain|tentative)\s*[:.]?\s*(?:the\s+)?$/i.test(
      before,
    ) ||
    /\b(?:whether|unclear if|unsure if|disputed that)\s+(?:the\s+)?$/i.test(before)
  )
    return false;
  return !qualifiedAfter(after, subject);
}

// Surface potential discrepancies. Explicit anchors prevent comparing unrelated amounts or dates.
export function compareSources(passages: RetrievedMatterPassage[]) {
  return analyseSources(passages).comparisons;
}

type Mention = { name: string; event: string; key: string; sourceId: string; quote: string };

// A short name may point to a first name or surname. Never assign it to a
// full name, even if only one candidate happens to appear in these excerpts.
function checkIdentities(mentions: Mention[]) {
  const byEvent = new Map<string, Map<string, Mention[]>>();
  for (const mention of mentions) {
    const names = byEvent.get(mention.event) ?? new Map<string, Mention[]>();
    const rows = names.get(mention.name) ?? [];
    rows.push(mention);
    names.set(mention.name, rows);
    byEvent.set(mention.event, names);
  }
  const unresolved = new Set<string>();
  const identityIssues = [];
  for (const [event, names] of byEvent) {
    for (const [short, rows] of names) {
      const initial = /^(\p{L})\.? (.+)$/u.exec(short);
      if (!initial && short.includes(" ")) continue;
      const candidates = [...names].flatMap(([name, entries]) => {
        if (name === short) return [];
        if (initial) {
          const [first] = name.split(" ");
          return first!.length > 1 &&
            !first!.endsWith(".") &&
            name.startsWith(initial[1]!) &&
            name.endsWith(" " + initial[2])
            ? entries
            : [];
        }
        return name.startsWith(short + " ") || name.endsWith(" " + short) ? entries : [];
      });
      if (!candidates.length) continue;
      for (const row of rows) unresolved.add(row.key);
      identityIssues.push({
        label: short + " · " + event,
        entries: [...rows, ...candidates].map(({ sourceId, quote }) => ({ sourceId, quote })),
      });
    }
  }
  return { unresolved, identityIssues };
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
  const mentions: Mention[] = [];
  const origin = new Map<string, string>();
  const seenText = new Map<string, string>();
  for (const { source, content } of passages) {
    if (source.ocr) continue;
    const text = content.normalize("NFC").toLowerCase().trim().replace(/\s+/g, " ");
    if (!seenText.has(text)) seenText.set(text, source.sourceId);
    origin.set(source.sourceId, seenText.get(text)!);
    function add(
      kind: Kind,
      label: string,
      value: string,
      normalized: string,
      quote: string,
      dayStamp?: number,
      person?: { name: string; event: string },
    ) {
      const key = kind + "/" + label;
      const group = groups.get(key) ?? { kind, label, entries: [] as Entry[] };
      if (
        group.entries.some(
          (row) => row.documentId === source.documentId && row.normalized === normalized,
        )
      )
        return;
      if (person) mentions.push({ ...person, key, quote, sourceId: source.sourceId });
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
      if (!isDirectStatement(content, match)) continue;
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

    // Compare named events only with a full calendar date. A location
    // mismatch is a review lead, never a determination of credibility.
    const places = content.matchAll(
      /\b(interview|hearing|meeting|trial)\s+(?:with|of|for)\s+([\p{L}’'-]+(?:[ \t]+[\p{L}’'-]+){0,3}?)\s+(?:was held|took place|occurred)\s+(?:in|at)\s+([\p{L}’'-]+(?:[ \t]+[\p{L}’'-]+){0,5}?)\s+on\s+(\d{1,2})\s+([a-z]+)\s+(\d{4})\b/giu,
    );
    const keyText = (text: string) => text.normalize("NFC").toLowerCase().replace(/\s+/g, " ");
    for (const match of places) {
      if (!isDirectStatement(content, match)) continue;
      const [, event, who, place, day, month, year] = match;
      if (/\b(?:not|either|or|possibly|perhaps|probably|allegedly)\b/i.test(place!)) continue;
      const date = dateKey(day!, month!, year);
      if (!date) continue;
      const label = keyText(event!) + " · " + keyText(who!);
      add(
        "locations",
        label + " · " + date,
        place!,
        keyText(place!),
        match[0],
        stamp(day!, month!, year!),
        { name: keyText(who!), event: keyText(event!) + " · " + date },
      );
    }
    // Only a specifically numbered interview can safely be compared across dates.
    for (const match of content.matchAll(
      /\binterview\s+#?(\d{1,8})\s+(?:was held|occurred|took place)\s+on\s+(\d{1,2})\s+([a-z]+)\s+(\d{4})\b/gi,
    )) {
      if (!isDirectStatement(content, match)) continue;
      const [, number, day, month, year] = match;
      const date = dateKey(day!, month!, year);
      if (date)
        add(
          "interview dates",
          "Interview " + number,
          date,
          date,
          match[0],
          stamp(day!, month!, year!),
        );
    }
    for (const match of content.matchAll(
      /(?:^|[.!?\n])\s*((?:\p{Lu}\.[ \t]+)?[\p{Lu}][\p{L}’'-]*(?:[ \t]+[\p{Lu}][\p{L}’'-]*){0,3})\s+(attended|did not attend|was present at|was absent from)\s+(?:the\s+)?(interview|hearing|meeting|trial)\s+on\s+(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})\b/gu,
    )) {
      const [, who, action, event, day, month, year] = match;
      if (
        !isDirectStatement(content, match, "attendance") ||
        /^(?:perhaps|reportedly|possibly|allegedly|apparently|probably|maybe|not|if|whether|either|neither)\b/i.test(
          who!,
        )
      )
        continue;
      const date = dateKey(day!, month!, year);
      if (!date) continue;
      const value = action === "attended" || action === "was present at" ? "present" : "absent";
      add(
        "attendance",
        keyText(who!) + " · " + event + " · " + date,
        value,
        value,
        match[0].replace(/^[.!?\s]+/, ""),
        stamp(day!, month!, year!),
        { name: keyText(who!), event: keyText(event!) + " · " + date },
      );
    }

    const amounts = content.matchAll(
      /\b(?:(?:correction|revision)[ \t]*:[ \t]*(?:the[ \t]+)?|(?:corrected|revised)[ \t]+)?invoice\s+#?([a-z0-9-]{1,30})\s+(?:total(?:led|s)?|amount)\s*(?:was|is|:)?\s*(AUD\s*\$?|A\$|\$)\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?)(?![\d\w]|[.,]\d)/gi,
    );
    for (const match of amounts) {
      if (!isDirectStatement(content, match, "total")) continue;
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
    // Require a numbered object and an explicit action. Do not infer service
    // from dispatch, or treat an early payment as proof of an error.
    for (const match of content.matchAll(
      /\b(invoice|notice|exhibit)\s+#?([a-z0-9-]{1,30})\s+(?:was\s+)?(paid(?:\s+in\s+full)?|sent|dispatched|received|collected|submitted|analysed|analyzed)\s+on\s+(?:(\d{1,2})\s+([a-z]+)\s+(\d{4})|(\d{4})-(\d{2})-(\d{2}))\b/gi,
    )) {
      const [, object, reference, verb, d, m, y, isoYear, isoMonth, isoDay] = match;
      if (!/\d/.test(reference!) || !isDirectStatement(content, match)) continue;
      const action = verb!.toLowerCase();
      const kind: Kind | undefined =
        object!.toLowerCase() === "invoice"
          ? action.startsWith("paid")
            ? "payment dates"
            : undefined
          : object!.toLowerCase() === "notice"
            ? action === "received"
              ? "receipt dates"
              : ["sent", "dispatched"].includes(action)
                ? "dispatch dates"
                : undefined
            : action === "collected"
              ? "collection dates"
              : action === "submitted"
                ? "submission dates"
                : /^analy[sz]ed$/.test(action)
                  ? "analysis dates"
                  : undefined;
      const day = d ?? isoDay!,
        month = m ?? months[Number(isoMonth) - 1],
        year = y ?? isoYear!;
      if (!kind || !month) continue;
      const date = dateKey(day, month, year);
      if (date)
        add(
          kind,
          object![0]!.toUpperCase() +
            object!.slice(1).toLowerCase() +
            " " +
            reference!.toUpperCase(),
          date,
          date,
          match[0],
          stamp(day, month, year),
        );
    }
    const deadlines = content.matchAll(
      /\b(?:(?:correction|revision)[ \t]*:[ \t]*(?:the[ \t]+)?|(?:corrected|revised)[ \t]+)?invoice\s+#?([a-z0-9-]{1,30})\s+(?:(?:is|was)\s+)?(due|issued)\s+(?:on\s+)?(\d{1,2})\s+([a-z]+)\s+(\d{4})\b/gi,
    );
    for (const match of deadlines) {
      const [, reference, action, day, month, year] = match;
      if (!isDirectStatement(content, match, action!.toLowerCase() === "issued" ? "issued" : "due"))
        continue;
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
  const { identityIssues, unresolved } = checkIdentities(mentions);
  for (const key of unresolved) groups.delete(key);
  const sequenceIssues = [];
  const orderRules: [Kind, Kind, string][] = [
    ["times", "end times", "End time precedes start time"],
    ["issue dates", "due dates", "Due date precedes issue date"],
    ["issue dates", "payment dates", "Payment recorded before issue · check prepayment"],
    ["dispatch dates", "receipt dates", "Receipt precedes dispatch"],
    ["collection dates", "submission dates", "Submission precedes collection"],
    ["collection dates", "analysis dates", "Analysis precedes collection"],
  ];
  const pairs = new Map<Entry, Set<Entry>>();
  function pair(entry: Entry, other: Entry) {
    const linked = pairs.get(entry) ?? new Set<Entry>();
    linked.add(other);
    pairs.set(entry, linked);
  }
  const flagged = new Map<Entry, string[]>();
  for (const group of groups.values()) {
    for (const [from, to, reason] of orderRules) {
      if (group.kind !== to || group.label.endsWith("(year unspecified)")) continue;
      const start = groups.get(from + "/" + group.label);
      if (!start) continue;
      const latest = start.entries.reduce((a, b) => (a.order > b.order ? a : b));
      const earliest = group.entries.reduce((a, b) => (a.order < b.order ? a : b));
      if (earliest.order >= latest.order) continue;
      const affected = [
        ...start.entries.filter((e) => e.order > earliest.order),
        ...group.entries.filter((e) => e.order < latest.order),
      ];
      for (const e of start.entries) if (e.order > earliest.order) pair(e, earliest);
      for (const e of group.entries) if (e.order < latest.order) pair(e, latest);
      for (const entry of affected) flagged.set(entry, [...(flagged.get(entry) ?? []), reason]);
      sequenceIssues.push({
        label: group.label,
        reason,
        entries: affected.map(({ sourceId, quote }) => ({ sourceId, quote })),
      });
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
  const reconciled = new Map<
    string,
    { sourceId: string; quote: string; support: string[]; disputed: boolean }
  >();
  for (const { key, normalized, sourceId, quote } of timeline) {
    if (unresolved.has(key)) continue;
    const id = key + "/" + normalized;
    const record = reconciled.get(id);
    if (record) {
      record.support.push(sourceId);
      continue;
    }
    const disputed = groups.get(key)!.entries.some((e) => e.normalized !== normalized);
    reconciled.set(id, { sourceId, quote, support: [], disputed });
  }
  const checks: Record<Kind, string> = {
    "payment dates": "Check remittance and bank records for the payment and any prepayment.",
    "dispatch dates": "Check the original dispatch log and addressee.",
    "receipt dates":
      "Check delivery confirmation and recipient identity. Receipt alone may not establish service.",
    "collection dates": "Check the original collection log and exhibit identifier.",
    "submission dates": "Compare the custody transfer and laboratory records.",
    "analysis dates": "Check the laboratory notes and date of analysis.",
    locations:
      "Does a recording or venue record confirm where the event took place? Arrival alone does not establish participation.",
    attendance: "Can an attendance register or recording confirm who was present?",
    "interview dates": "Does the original recording confirm the interview number and date?",
    times: "Does the original record confirm the start time and time zone?",
    "end times": "Does the original record confirm the end time and date?",
    totals: "Does the original invoice confirm the total, currency and tax treatment?",
    "due dates": "Do the payment terms confirm the stated due date?",
    "issue dates": "Does the issued copy confirm the invoice date?",
  };
  const singleSource = [...groups.values()].flatMap(({ kind, entries }) => {
    if (entries.length !== 1) return [];
    const { sourceId, quote } = entries[0]!;
    return [{ sourceId, quote, check: checks[kind] }];
  });
  const prior: Partial<Record<Kind, [Kind, string]>> = {
    "analysis dates": ["collection dates", "collection log"],
    "submission dates": ["collection dates", "collection log"],
    "receipt dates": ["dispatch dates", "dispatch record"],
    "payment dates": ["issue dates", "issued invoice"],
    "due dates": ["issue dates", "issued invoice"],
    "end times": ["times", "start time"],
  };
  const timelineByKey = new Map(timeline.map((e) => [e.key + "/" + e.normalized, e]));
  // Keep both competing values and their supporting quotations together.
  const accounts = [...groups.values()]
    .flatMap(({ kind, label, entries }) => {
      const values = new Map<string, Entry[]>();
      for (const entry of entries) {
        const rows = values.get(entry.normalized) ?? [];
        rows.push(entry);
        values.set(entry.normalized, rows);
      }
      return [...values.values()].map((rows) => {
        const row = rows[0]!;
        const dependency = prior[kind];
        const missing =
          dependency && !groups.has(dependency[0] + "/" + label) ? dependency[1] : null;
        const event = timelineByKey.get(kind + "/" + label + "/" + row.normalized);
        const day = event?.day.toString().padStart(8, "0");
        const date = day ? day.slice(0, 4) + "-" + day.slice(4, 6) + "-" + day.slice(6) : "";
        return {
          kind,
          label,
          date,
          missing,
          related: [...(pairs.get(row) ?? [])].map(({ sourceId, quote }) => ({ sourceId, quote })),
          minutes: event?.minutes ?? -1,
          value: row.value,
          disputed: values.size > 1,
          check: checks[kind],
          warnings: [...new Set(rows.flatMap((e) => flagged.get(e) ?? []))],
          distinct: new Set(rows.map((e) => origin.get(e.sourceId))).size,
          citations: rows.map(({ sourceId, quote }) => ({ sourceId, quote })),
        };
      });
    })
    .sort(
      (a, b) =>
        Number(!a.date) - Number(!b.date) || a.date.localeCompare(b.date) || a.minutes - b.minutes,
    );
  return {
    accounts,
    comparisons,
    identityIssues,
    sequenceIssues,
    singleSource,
    timeline: [...reconciled.values()],
  };
}

// Only called after dateKey validates the calendar date. No local timezone conversion.
function stamp(day: string, month: string, year: string) {
  return (
    Number(year) * 10000 +
    (months.findIndex((name) => name.toLowerCase() === month.toLowerCase()) + 1) * 100 +
    Number(day)
  );
}

export type EvidenceAccount = ReturnType<typeof analyseSources>["accounts"][number];

export function reviewWindow(accounts: EvidenceAccount[]) {
  const priority = (a: EvidenceAccount) => a.disputed || a.warnings.length > 0;
  const chosen = new Set(
    [...accounts.filter(priority), ...accounts.filter((a) => !priority(a))].slice(0, 200),
  );
  return { accounts: accounts.filter((a) => chosen.has(a)), accountCount: accounts.length };
}
