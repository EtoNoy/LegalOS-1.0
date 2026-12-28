import type { Assignment } from "./evidence-task";
import { useState, useRef, useEffect } from "react";
import { ArrowDownUp, ArrowRightLeft, CalendarDays, TriangleAlert } from "lucide-react";
import type { EvidenceAccount } from "@/lib/legalos/ai/comparison";
import "./evidence-timeline.css";

type Source = { version?: string | null; label: string; file: string };
type Props = {
  accounts: EvidenceAccount[];
  accountCount: number;
  sources: Record<string, Source>;
  open: (version: string) => void;
  local?: boolean;
  search?: boolean;
  assign?: Assignment;
  prepare?: ((q: string) => void) | undefined;
};
const dateLabel = (a: EvidenceAccount) =>
  a.date
    ? new Date(a.date + "T00:00:00Z").toLocaleDateString("en-AU", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "No full date";
const eventName = (a: EvidenceAccount) =>
  ({
    "issue dates": "Issued",
    "due dates": "Due",
    "payment dates": "Paid",
    "dispatch dates": "Dispatched",
    "receipt dates": "Received",
    "collection dates": "Collected",
    "submission dates": "Submitted",
    "analysis dates": "Analysed",
    "interview dates": "Interview held",
    times: "Started",
    "end times": "Ended",
    attendance: "Attendance",
    locations: "Location",
    totals: "Total",
  })[a.kind];
const flagged = (a: EvidenceAccount) => a.disputed || a.warnings.length > 0;
const categories = {
  All: () => true,
  "Needs review": flagged,
  "Repeated text": (a: EvidenceAccount) => a.distinct < a.citations.length,
  "One document": (a: EvidenceAccount) => a.citations.length === 1,
  "Missing context": (a: EvidenceAccount) => !!a.missing,
  Undated: (a: EvidenceAccount) => !a.date,
};
export function EvidenceTimeline({
  accounts,
  accountCount,
  sources,
  open,
  local,
  search,
  assign,
  prepare,
}: Props) {
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<keyof typeof categories>("All");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [file, setFile] = useState("");
  const [descending, reverse] = useState(false);
  const [pins, pin] = useState<number[]>([]);
  const pairPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (pins.length === 2) {
      pairPanel.current?.focus({ preventScroll: true });
      pairPanel.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [pins]);
  const [limit, expand] = useState(15);
  const files = new Map<string, string>();
  if (!local)
    for (const a of accounts)
      for (const c of a.citations) {
        const s = sources[c.sourceId];
        if (s?.version) files.set(s.version, s.file);
      }
  const matching = accounts
    .map((a, i) => ({ a, i }))
    .filter(
      ({ a }) =>
        categories[filter](a) &&
        (!from || a.date >= from) &&
        (!to || (a.date && a.date <= to)) &&
        (!file || a.citations.some((c) => sources[c.sourceId]?.version === file)) &&
        [
          a.label,
          a.kind,
          a.value,
          ...a.warnings,
          ...a.citations.flatMap((c) => [c.quote, sources[c.sourceId]?.label]),
        ]
          .join(" ")
          .toLowerCase()
          .includes(term.trim().toLowerCase()),
    );
  if (descending)
    matching.sort(({ a }, { a: b }) => b.date.localeCompare(a.date) || b.minutes - a.minutes);
  function reset() {
    setFilter("All");
    setFrom("");
    setTo("");
    setTerm("");
    setFile("");
    expand(15);
    reverse(false);
  }
  const selected = pins.flatMap((i) => (accounts[i] ? [accounts[i]!] : []));
  const [first, second] = selected;
  const days =
    first?.date && second?.date
      ? Math.abs(Date.parse(first.date) - Date.parse(second.date)) / 86400000
      : null;
  function citations(a: EvidenceAccount) {
    return (
      <div className="ev-quotes">
        {a.citations.map(({ sourceId, quote }) => {
          const s = sources[sourceId];
          return (
            <div key={sourceId}>
              <blockquote>“{quote}”</blockquote>
              {search && <a href={"#matter-source-" + sourceId}>{sourceId} · View excerpt</a>}
              {s?.version ? (
                <button onClick={() => open(s.version!)}>{s.label}</button>
              ) : (
                <span>{s?.label}</span>
              )}
              {assign && (
                <button onClick={() => assign(sourceId, "Verify recorded " + a.kind)}>
                  Assign review
                </button>
              )}
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <details className="ev-desk" open={!search}>
      <summary>
        <CalendarDays size={18} /> Evidence timeline{" "}
        <span>
          {accounts.length} accounts · {accounts.filter(flagged).length} to review
        </span>
      </summary>
      <div className="ev-inner">
        <p>
          Explicit statements in{" "}
          {local
            ? "this PDF. Repeated values retain the first page"
            : search
              ? "retrieved excerpts"
              : "indexed files"}
          . OCR is excluded. Matching text can share an origin. Verify the event, parties and
          original documents.
        </p>
        {accountCount > accounts.length && (
          <strong role="status">
            Showing {accounts.length} of {accountCount} accounts with discrepancies prioritised.
            Filters cover the displayed subset.
          </strong>
        )}
        <div className="ev-tabs">
          {(Object.keys(categories) as (keyof typeof categories)[]).map((k) => (
            <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {k} · {accounts.filter(categories[k]).length}
            </button>
          ))}
        </div>
        <div className="ev-controls">
          <label>
            Search
            <input
              type="search"
              placeholder="Name, event or quote"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </label>
          {!local && (
            <label>
              Document
              <select value={file} onChange={(e) => setFile(e.target.value)}>
                <option value="">All documents</option>
                {[...files].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            From
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        <div className="ev-bar">
          <span role="status">{matching.length} results</span>
          <button onClick={() => reverse(!descending)}>
            <ArrowDownUp size={14} />
            {descending ? "Newest first" : "Oldest first"}
          </button>
          <button onClick={reset}>Reset filters</button>
        </div>
        {from && to && from > to && (
          <p role="alert">Choose an end date on or after the start date.</p>
        )}
        {first && (
          <section className="ev-pair" tabIndex={-1} ref={pairPanel} aria-label="Pinned accounts">
            <div className="ev-bar">
              <b>Compare accounts</b>
              <button onClick={() => pin([])}>Clear comparison</button>
            </div>
            {second ? (
              <p>
                {first.kind === second.kind && first.label === second.label
                  ? "Different values for the same recorded subject. "
                  : "Check whether these records concern the same event. "}
                {days !== null &&
                  (days === 0
                    ? "Same calendar date."
                    : days === 1
                      ? "1 calendar day apart."
                      : days + " calendar days apart.")}
              </p>
            ) : (
              <p>Select another account below. Selections stay visible across filters.</p>
            )}
            <div className="ev-columns">
              {selected.map((a, i) => (
                <div key={i}>
                  <b>
                    {a.label} · {eventName(a)}
                  </b>
                  <p>{a.kind.endsWith("dates") ? a.value : dateLabel(a) + " · " + a.value}</p>
                  {citations(a)}
                </div>
              ))}
            </div>
          </section>
        )}
        <ol>
          {matching.slice(0, limit).map(({ a, i }) => {
            const related = accounts.findIndex((b) =>
              a.related.some((r) =>
                b.citations.some((c) => r.sourceId === c.sourceId && r.quote === c.quote),
              ),
            );
            const other = accounts.findIndex(
              (b) => b !== a && a.kind === b.kind && a.label === b.label,
            );
            return (
              <li key={i} className={flagged(a) ? "ev-flag" : ""}>
                <div className="ev-bar">
                  <time>{dateLabel(a)}</time>
                  {flagged(a) && (
                    <strong>
                      <TriangleAlert size={14} />{" "}
                      {a.disputed ? "Accounts differ" : "Check sequence"}
                    </strong>
                  )}
                </div>
                <h4>
                  {a.label} · {eventName(a)}
                </h4>
                {!a.kind.endsWith("dates") && <b>{a.value}</b>}
                {a.missing && <p>No matching {a.missing} detected in the analysed excerpts.</p>}
                {a.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
                <div className="ev-bar">
                  <span>
                    {a.citations.length} document{a.citations.length === 1 ? "" : "s"}
                    {a.distinct < a.citations.length ? " · repeated excerpt" : ""}
                  </span>
                  {related >= 0 && <button onClick={() => pin([i, related])}>Check order</button>}
                  {other >= 0 && (
                    <button onClick={() => pin([i, other])}>Compare alternative</button>
                  )}
                  <button
                    aria-pressed={pins.includes(i)}
                    disabled={pins.length === 2 && !pins.includes(i)}
                    onClick={() =>
                      pin(pins.includes(i) ? pins.filter((j) => j !== i) : [...pins, i])
                    }
                  >
                    <ArrowRightLeft size={14} />
                    {pins.includes(i) ? "Unpin" : "Pin"}
                  </button>
                </div>
                <details>
                  <summary>Sources and verification</summary>
                  {citations(a)}
                  <p>{a.check}</p>
                  {prepare && (
                    <button
                      onClick={() =>
                        prepare(
                          (
                            "Compare records for " +
                            a.label +
                            " (" +
                            a.kind +
                            "). " +
                            a.check +
                            " Quote each account, distinguish repetition from corroboration and identify missing context."
                          ).slice(0, 500),
                        )
                      }
                    >
                      Prepare evidence question
                    </button>
                  )}
                </details>
              </li>
            );
          })}
        </ol>
        {!matching.length && <p>No matching accounts. Try resetting the filters.</p>}
        {matching.length > limit && (
          <button onClick={() => expand(limit + 15)}>Show more accounts</button>
        )}
      </div>
    </details>
  );
}
