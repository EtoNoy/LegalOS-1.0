import { CostReview } from "./cost-review";
import { checkTimeSources } from "@/lib/legalos/time-billing.functions";
import { useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Temporal } from "@js-temporal/polyfill";
import { Button } from "@/components/ui/button";
import { reviewTime, draftTimeInvoice } from "@/lib/legalos/time-billing.functions";
import { audit, price, estimate, type Work } from "@/lib/legalos/time-billing";
import { parseCents, formatBillingAmount as money } from "@/lib/legalos/billing-decimal";
import { ProfilePages } from "./profile-pages";

type Props = {
  firmId: string;
  today: string;
  defaults:
    | { currency: string; taxRate: number; taxLabel: string; paymentInstructions: string }
    | undefined;
};
type Line = { row: Work; rate: string; narrative: string };
export function TimeBilling({ firmId, today, defaults }: Props) {
  const [open, toggle] = useState(false);
  const [from, start] = useState(() =>
    Temporal.PlainDate.from(today).subtract({ days: 29 }).toString(),
  );
  const [to, end] = useState(today);
  const [scope, setScope] = useState({ firmId, from, to });
  const [matter, select] = useState(""),
    [rate, setRate] = useState(""),
    [offset, page] = useState(0);
  const [view, filter] = useState("all");
  const [lines, set] = useState<Line[]>([]);
  const [notes, write] = useState("");
  const [confirmed, confirm] = useState(false);
  const [message, say] = useState("");
  const [busy, lock] = useState(false);
  const pending = useRef(false);
  const cache = useQueryClient();
  const load = useServerFn(reviewTime),
    draft = useServerFn(draftTimeInvoice);
  const query = useQuery({
    queryKey: ["firm", firmId, "time-register", "allocation", scope],
    queryFn: ({ signal }) => load({ data: scope, signal }),
    enabled: open,
    gcTime: 0,
    retry: false,
    staleTime: 0,
  });
  const rows = audit(query.data ?? []);
  const matters = new Map(rows.map((r) => [r.matterId, r.client + " / " + r.matter]));
  const matched = rows.filter(
    (r) =>
      (!matter || r.matterId === matter) &&
      (view === "all" ||
        (view === "linked" ? r.link : view === "review" ? r.duplicate || r.changed : !r.link)),
  );
  const visible = matched.slice(offset, offset + 20);
  const available = matched.filter((r) => !r.link);
  const minutes = available.reduce((n, r) => n + r.minutes, 0);
  const currency = defaults?.currency ?? "";
  const pricing = defaults
    ? estimate(
        lines.map((l) => ({ minutes: l.row.minutes, rate: l.rate })),
        defaults.taxRate,
      )
    : null;
  const stale = lines.some(
    (l) =>
      !rows.some(
        (r) =>
          r.id === l.row.id &&
          !r.link &&
          r.updated === l.row.updated &&
          r.clientId === l.row.clientId &&
          r.matterId === l.row.matterId,
      ),
  );
  function change(next: Line[]) {
    set(next);
    confirm(false);
  }
  function clear() {
    change([]);
    write("");
    page(0);
  }
  function discard() {
    return !lines.length || window.confirm("Discard the selected time and draft wording?");
  }
  function add(row: Work) {
    if (!lines.length) write(defaults?.paymentInstructions ?? "");
    select(row.matterId);
    page(0);
    change([
      ...lines,
      { row, rate, narrative: row.date + " · Professional services · " + row.minutes + " min" },
    ]);
  }
  async function save() {
    const first = lines[0]?.row;
    if (pending.current || !first?.clientId || !defaults || stale || !confirmed || !pricing?.total)
      return;
    pending.current = true;
    lock(true);
    say("");
    try {
      const number = await draft({
        data: {
          firmId,
          matterId: first.matterId,
          clientId: first.clientId,
          issued: today,
          currency: currency as "AUD" | "GBP" | "NZD" | "USD",
          tax: defaults.taxRate,
          notes,
          lines: lines.map((l) => ({
            id: l.row.id,
            updated: l.row.updated,
            description: l.narrative.trim(),
            rate: parseCents(l.rate),
          })),
        },
      });
      clear();
      say("Draft " + number + " saved. Review it in Invoices. Nothing was issued or sent.");
      for (const k of ["invoices", "billing-summary"])
        void cache.invalidateQueries({ queryKey: ["firm", firmId, k] });
      void cache.invalidateQueries({ queryKey: ["crm", firmId] });
    } catch {
      confirm(false);
      say(
        "Draft could not be confirmed. Check invoice links, current rates and billing access before retrying.",
      );
    } finally {
      await query.refetch();
      pending.current = false;
      lock(false);
    }
  }
  return (
    <section className="my-4 space-y-4 rounded-lg border p-4">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <h2 className="font-semibold">Time billing review</h2>
          <p>Check billable work, model fees and prepare a draft for one matter.</p>
        </div>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            if (open && !discard()) return;
            clear();
            toggle(!open);
          }}
        >
          {open ? "Close review" : "Review billable time"}
        </Button>
      </div>
      {open && (
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <p className="notice-band">
            Unlinked entries may already appear on manual or historical invoices. Check prior
            billing and the costs agreement. Only work marked billable appears here.
          </p>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!discard()) return;
              clear();
              select("");
              say("");
              if (from === scope.from && to === scope.to) void query.refetch();
              else setScope({ firmId, from, to });
            }}
          >
            <label>
              From
              <input
                type="date"
                className="field block"
                required
                max={to}
                value={from}
                onChange={(e) => start(e.target.value)}
              />
            </label>
            <label>
              Through
              <input
                type="date"
                className="field block"
                required
                min={from}
                max={today}
                value={to}
                onChange={(e) => end(e.target.value)}
              />
            </label>
            <Button type="submit">Load period</Button>
          </form>
          <p role="status">{message}</p>
          {query.isError ? (
            <p role="alert">
              Review unavailable. Check billing access or choose a shorter period with at most 1,000
              billable entries.
            </p>
          ) : query.isFetching || query.isPending ? (
            <p>Checking time and invoice links…</p>
          ) : (
            <>
              <p>
                {scope.from} to {scope.to} · {rows.length} billable entries ·{" "}
                {rows.filter((r) => r.duplicate).length} possible duplicates ·{" "}
                {rows.filter((r) => r.changed).length} changed after linking
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <label className="min-w-0">
                  Matter
                  <select
                    className="select-field block max-w-full"
                    value={matter}
                    onChange={(e) => {
                      if (!discard()) return;
                      clear();
                      select(e.target.value);
                    }}
                  >
                    <option value="">All matters</option>
                    {Array.from(matters, ([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Show
                  <select
                    className="select-field block"
                    value={view}
                    onChange={(e) => {
                      filter(e.target.value);
                      page(0);
                    }}
                  >
                    <option value="all">All time</option>
                    <option value="free">Unlinked</option>
                    <option value="linked">Linked</option>
                    <option value="review">Duplicates or changes</option>
                  </select>
                </label>
                <label>
                  Indicative hourly rate ({currency})
                  <input
                    className="field block"
                    inputMode="decimal"
                    value={rate}
                    placeholder="e.g. 350.00"
                    onChange={(e) => setRate(e.target.value)}
                  />
                </label>
              </div>
              <p>
                {matched.length} matches · {minutes} unlinked minutes · Estimated fees before tax{" "}
                {money(
                  available.reduce((sum, r) => sum + price(r.minutes, rate), 0),
                  currency,
                )}
                . The rate applies to new selections.
              </p>
              {visible.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-t py-2"
                >
                  <div className="min-w-0 flex-1 break-words">
                    <strong>
                      {r.client} · {r.matter}
                    </strong>
                    <p>
                      {r.date} · {r.author} · {r.minutes} min · {r.description}
                    </p>
                    {r.duplicate && (
                      <strong>
                        Possible duplicate · check matching date, author, time and description
                      </strong>
                    )}
                    {r.link && (
                      <p>
                        {r.link.number} · {r.link.status} · {r.link.minutes} min at{" "}
                        {money(r.link.rate, r.link.currency)} per hour{" "}
                        {r.changed && "· Work log changed after linking"}
                      </p>
                    )}
                  </div>
                  {!r.link && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={
                        !r.clientId ||
                        !defaults ||
                        lines.length >= 100 ||
                        lines.some((l) => l.row.id === r.id) ||
                        !(price(r.minutes, rate) > 0)
                      }
                      onClick={() => add(r)}
                    >
                      {lines.some((l) => l.row.id === r.id) ? "Selected" : "Add to draft"}
                    </Button>
                  )}
                </div>
              ))}
              <ProfilePages
                label="Time entries"
                offset={offset}
                size={20}
                shown={visible.length}
                total={matched.length}
                change={page}
              />
              {!defaults && (
                <p role="alert">Billing settings unavailable. Draft creation disabled.</p>
              )}
              {!!lines.length && (
                <div className="space-y-4 rounded-md border p-4">
                  <h3 className="font-semibold">
                    Draft · {lines[0]?.row.client} · {lines[0]?.row.matter}
                  </h3>
                  <p>
                    Issue date {today} · Firm payment terms · Up to 100 entries. Only the invoice
                    wording goes on each line. Internal time descriptions stay here. Leaving Time
                    clears the draft.
                  </p>
                  {lines[0]?.row.clientId && currency && !stale && (
                    <CostReview
                      key={lines[0].row.matterId}
                      firmId={firmId}
                      clientId={lines[0].row.clientId}
                      matterId={lines[0].row.matterId}
                      draft={{
                        currency,
                        total: pricing?.total ?? null,
                        lines: lines.map((l) => ({
                          id: l.row.id,
                          date: l.row.date,
                          description: l.row.description,
                          wording: l.narrative,
                          amount: price(l.row.minutes, l.rate),
                        })),
                        remove: (id) => change(lines.filter((l) => l.row.id !== id)),
                      }}
                    />
                  )}
                  {stale && (
                    <p role="alert">
                      A selected entry changed or was linked. Remove it before continuing.
                    </p>
                  )}
                  {lines.map((l, i) => (
                    <div key={l.row.id} className="space-y-2 border-t pt-2">
                      <p>
                        {l.row.date} · {l.row.author} · {l.row.minutes} min · {l.row.description}
                      </p>
                      <label className="block">
                        Invoice wording
                        <input
                          className="field w-full"
                          maxLength={500}
                          value={l.narrative}
                          onChange={(e) =>
                            change(
                              lines.map((v, j) =>
                                j === i ? { ...v, narrative: e.target.value } : v,
                              ),
                            )
                          }
                        />
                      </label>
                      <label>
                        Hourly rate
                        <input
                          className="field"
                          inputMode="decimal"
                          value={l.rate}
                          onChange={(e) =>
                            change(
                              lines.map((v, j) => (j === i ? { ...v, rate: e.target.value } : v)),
                            )
                          }
                        />
                      </label>
                      <strong>{money(price(l.row.minutes, l.rate), currency)}</strong>{" "}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => change(lines.filter((v) => v !== l))}
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                  <label className="block">
                    Payment instructions
                    <textarea
                      className="field w-full"
                      value={notes}
                      maxLength={5000}
                      onChange={(e) => {
                        confirm(false);
                        write(e.target.value);
                      }}
                    />
                  </label>
                  {pricing && (
                    <p>
                      Fees {money(pricing.subtotal, currency)} · {defaults?.taxLabel}{" "}
                      {money(pricing.tax, currency)} ·{" "}
                      <strong>Total {money(pricing.total, currency)}</strong>
                    </p>
                  )}
                  <label className="block">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => confirm(e.target.checked)}
                    />{" "}
                    I checked prior invoices, duplicate entries, rates and client-facing wording.
                  </label>
                  <Button
                    disabled={
                      !confirmed ||
                      !pricing?.total ||
                      stale ||
                      lines.some((l) => !l.narrative.trim() || !(price(l.row.minutes, l.rate) > 0))
                    }
                    onClick={save}
                  >
                    {busy ? "Creating…" : "Create draft invoice"}
                  </Button>
                </div>
              )}
            </>
          )}
        </fieldset>
      )}
    </section>
  );
}
export function TimeSources({
  firmId,
  invoiceId,
  currency,
}: {
  firmId: string;
  invoiceId: string;
  currency: string;
}) {
  const load = useServerFn(checkTimeSources);
  const query = useQuery({
    queryKey: ["firm", firmId, "time-register", "sources", invoiceId],
    queryFn: ({ signal }) => load({ data: { firmId, invoiceId }, signal }),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  if (query.isError)
    return (
      <p role="alert">
        Time links could not be checked.{" "}
        <Button variant="outline" onClick={() => query.refetch()}>
          Retry
        </Button>
      </p>
    );
  if (query.isPending || query.isFetching) return <p role="status">Checking linked time…</p>;
  if (!query.data.length) return null;
  const changed = query.data.filter((item) => item.status !== "Matches work log");
  return (
    <section className="billing-payment-history">
      <h2>Time allocation check</h2>
      <p>Original minutes and rates are retained separately from the work log.</p>
      {!!changed.length && (
        <p role="alert" className="notice-band">
          Review {changed.length} source discrepancies before relying on this invoice. No amounts
          have been adjusted.
        </p>
      )}
      {query.data.map((item) => (
        <div key={item.line} className="border-b py-2 text-sm">
          <strong>
            Line {item.line} · {item.minutes} min at {money(item.rate, currency)}/hr ·{" "}
            {money(item.amount, currency)}
          </strong>
          <p>
            {item.status}{" "}
            {item.date && "· Current log " + item.date + " · " + item.currentMinutes + " min"}
          </p>
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => query.refetch()}>
        Recheck sources
      </Button>
    </section>
  );
}
