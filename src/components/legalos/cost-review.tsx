import { EstimateHistory } from "./cost-revisions";
import { capturePlan } from "@/lib/legalos/cost-revisions";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { loadCosts } from "@/lib/legalos/cost-review.functions";
import {
  compareCharges,
  phaseFee,
  type Phase,
  costCsv,
  forecast,
  type Proposal,
  type Charge,
} from "@/lib/legalos/cost-review";
import { formatBillingAmount } from "@/lib/legalos/billing-decimal";
import { ProfilePages } from "./profile-pages";

type Props = {
  firmId: string;
  matterId: string;
  clientId: string;
  draft?: {
    currency: string;
    total: number | null;
    lines: Proposal[];
    remove: (id: string) => void;
  };
};
export function CostReview(props: Props) {
  const [open, toggle] = useState(false);
  return (
    <section className="my-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">Costs and prior charges</h3>
          <p className="text-sm">Compare matter invoices and test a tax-inclusive estimate.</p>
        </div>
        <Button type="button" variant="outline" aria-expanded={open} onClick={() => toggle(!open)}>
          {open ? "Close cost review" : "Review costs"}
        </Button>
      </div>
      {open && <Report {...props} />}
    </section>
  );
}
function Report({ draft, ...scope }: Props) {
  const load = useServerFn(loadCosts);
  const query = useQuery({
    queryKey: ["firm", scope.firmId, "invoices", "cost-review", scope],
    queryFn: ({ signal }) => load({ data: scope, signal }),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const [phases, plan] = useState<Phase[]>([]);
  const [currency, choose] = useState("");
  const [budget, estimate] = useState(""),
    [extra, project] = useState("");
  const [message, say] = useState("");
  const [busy, lock] = useState(false);
  const job = useRef<AbortController | null>(null);
  const current = useRef(draft);
  current.current = draft;
  useEffect(() => () => job.current?.abort(), []);
  if (query.isError)
    return (
      <p role="alert">
        Could not verify the complete matter history. Check billing access and the 1,000 invoice
        limit.{" "}
        <Button type="button" onClick={() => query.refetch()}>
          Retry
        </Button>
      </p>
    );
  if (query.isPending || query.isFetching) return <p role="status">Checking invoice history…</p>;
  const report = query.data;
  const codes = [
    ...new Set([
      ...(draft ? [draft.currency] : []),
      ...report.rows.map((r) => r.currency),
      "AUD",
      "NZD",
      "GBP",
      "USD",
    ]),
  ];
  const code = currency || codes[0]!;
  const rows = report.rows.filter((r) => r.currency === code);
  const selected = draft?.currency === code ? draft.total : 0;
  const model = selected === null ? null : forecast(rows, selected, budget, extra, phases);
  const money = (n: number) => formatBillingAmount(n, code);
  async function download() {
    if (!model || !code || selected === null || job.current) return;
    const controller = new AbortController();
    job.current = controller;
    lock(true);
    say("");
    try {
      const fresh = await load({ data: scope, signal: controller.signal });
      controller.signal.throwIfAborted();
      if (
        JSON.stringify(fresh) !== JSON.stringify(report) ||
        JSON.stringify(current.current) !== JSON.stringify(draft)
      ) {
        say("The draft or invoice history changed. Check the new totals before exporting.");
        void query.refetch();
        return;
      }
      const csv = costCsv(report.matter, code, rows, selected, model, phases);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
      );
      link.download = "matter-costs-" + code + ".csv";
      try {
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }
      say("Download requested. Keep the forecast confidential.");
    } catch {
      if (!controller.signal.aborted) {
        say("Export stopped. Check your access.");
        void query.refetch();
      }
    } finally {
      job.current = null;
      lock(false);
    }
  }
  return (
    <fieldset disabled={busy} className="mt-4 min-w-0 space-y-4">
      <p className="text-sm">
        {report.matter} · All dates · Includes paid invoices and drafts. Excludes void and
        client-only invoices. Payments do not reduce incurred costs.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label>
          Currency
          <select
            className="select-field block"
            value={code}
            onChange={(e) => {
              if (
                (budget || extra || phases.length) &&
                !window.confirm("Changing currency clears this forecast. Continue?")
              )
                return;
              choose(e.target.value);
              plan([]);
              estimate("");
              project("");
              say("");
            }}
          >
            {codes.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Agreed estimate including tax
          <input
            className="field block"
            inputMode="decimal"
            value={budget}
            onChange={(e) => {
              choose(code);
              estimate(e.target.value);
            }}
          />
        </label>
        <label>
          Further costs including tax
          <input
            className="field block"
            inputMode="decimal"
            value={extra}
            onChange={(e) => {
              choose(code);
              project(e.target.value);
            }}
          />
        </label>
        <Button variant="outline" onClick={() => query.refetch()}>
          Refresh history
        </Button>
      </div>
      {!rows.length && (
        <p>No saved matter invoices in {code}. Check the currency before planning.</p>
      )}
      <div className="space-y-3 rounded-md border p-3">
        <h4 className="font-semibold">Plan future work</h4>
        <p className="text-sm">
          Use tax-inclusive hourly rates for each phase. Keep this work out of further costs to
          avoid counting it twice.
        </p>
        {phases.map((phase, index) => {
          const update = (change: Partial<Phase>) =>
            plan(phases.map((p, i) => (i === index ? { ...p, ...change } : p)));
          return (
            <div key={index} className="flex flex-wrap items-end gap-2">
              <label>
                Phase {index + 1}
                <input
                  className="field block"
                  maxLength={100}
                  value={phase.name}
                  placeholder="e.g. Hearing preparation"
                  onChange={(e) => update({ name: e.target.value })}
                />
              </label>
              <label>
                Hours
                <input
                  className="field block max-w-28"
                  inputMode="decimal"
                  value={phase.hours}
                  onChange={(e) => update({ hours: e.target.value })}
                />
              </label>
              <label>
                Hourly rate with tax
                <input
                  className="field block max-w-40"
                  inputMode="decimal"
                  value={phase.rate}
                  onChange={(e) => update({ rate: e.target.value })}
                />
              </label>
              <strong>{money(phaseFee(phase))}</strong>
              <Button variant="ghost" onClick={() => plan(phases.filter((_, i) => i !== index))}>
                Remove phase
              </Button>
            </div>
          );
        })}
        <Button
          variant="outline"
          disabled={phases.length >= 20}
          onClick={() => {
            choose(code);
            plan([...phases, { name: "", hours: "", rate: "" }]);
          }}
        >
          Add phase
        </Button>
      </div>
      {model && selected !== null ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Issued", model.issued],
              ["Existing drafts", model.drafts],
              ["Proposed draft", selected],
              ["Projected total", model.total],
            ].map(([name, amount]) => (
              <div key={name} className="rounded-md border p-3">
                <small>{name}</small>
                <strong className="block break-words">{money(Number(amount))}</strong>
              </div>
            ))}
          </div>
          {model.limit !== null && model.remaining !== null && (
            <div className="space-y-2">
              <p role="status">
                <strong>{model.status}</strong> · {money(Math.abs(model.remaining))}{" "}
                {model.remaining < 0 ? "over" : "remaining"} · {money(model.limit)} estimate
              </p>
              <progress
                aria-label="Estimated cost used"
                className="w-full"
                value={Math.min(model.total, model.limit)}
                max={model.limit}
              />
              {model.status !== "Below estimate" && (
                <p className="notice-band">
                  Review the costs agreement and any update needed before proceeding.
                </p>
              )}
            </div>
          )}
          <Button variant="outline" onClick={download}>
            Export cost forecast CSV
          </Button>
        </>
      ) : (
        <p role="alert">
          Check the proposed draft and enter valid amounts with up to two decimal places. The
          estimate must be positive. Enter a name, hours and a positive rate for every phase.
        </p>
      )}
      <p className="text-sm">
        Unsaved inputs are temporary. Check that the estimate covers these invoices and taxes. Each
        currency is separate.
      </p>
      {!draft && (
        <EstimateHistory
          key={code}
          {...scope}
          currency={code}
          billed={rows.reduce((n, r) => n + r.amount_cents, 0)}
          plan={
            model && model.limit
              ? capturePlan(budget, extra, model.issued + model.drafts, phases)
              : null
          }
          restore={(p) => {
            choose(code);
            estimate(p.budget);
            project(p.extra);
            plan(p.phases);
            say("Loaded saved inputs. Review recalculated totals above.");
          }}
        />
      )}
      <p role="status">{busy ? "Checking current records…" : message}</p>
      {draft && draft.currency !== code && (
        <p>Switch to {draft.currency} to include the proposed draft and compare charges.</p>
      )}
      {draft && draft.currency === code && draft.lines.length > 0 && (
        <Compare rows={rows} draft={draft} />
      )}
      <History key={code} rows={rows} currency={code} />
    </fieldset>
  );
}
function Compare({ rows, draft }: { rows: Charge[]; draft: NonNullable<Props["draft"]> }) {
  const [id, select] = useState("");
  const line = draft.lines.find((l) => l.id === id) ?? draft.lines[0]!;
  const result = compareCharges(rows, [line])[0]!;
  return (
    <div className="space-y-2 border-t pt-3">
      <h4 className="font-semibold">Prior charge comparison</h4>
      <label>
        Proposed time entry
        <select
          className="select-field block max-w-full"
          value={line.id}
          onChange={(e) => select(e.target.value)}
        >
          {draft.lines.map((l, i) => (
            <option key={l.id} value={l.id}>
              {i + 1}. {l.date} · {l.description.slice(0, 80)}
            </option>
          ))}
        </select>
      </label>
      <p>
        {line.wording} · {formatBillingAmount(line.amount, draft.currency)} before tax
      </p>
      <p>
        {result.matches.length} possible matches by wording or work date. Check prior invoices
        manually even if none appear. The same fee alone does not establish a match.
      </p>
      <div className="max-h-64 overflow-auto">
        {result.matches.slice(0, 50).map((m) => (
          <article className="border-b py-2" key={m.number + "-" + m.position}>
            <strong>
              {m.number} · line {m.position + 1} · {m.status} · {m.issued}
            </strong>
            <p>
              {m.description} · {formatBillingAmount(m.amount, draft.currency)}
            </p>
            <small>
              {m.reasons.join(" · ")} · {m.linked ? "Has time allocation" : "No time allocation"}
            </small>
          </article>
        ))}
      </div>
      {result.matches.length > 50 && (
        <p>Showing the first 50 matches. Use the invoice history below for further review.</p>
      )}
      <Button variant="outline" onClick={() => draft.remove(line.id)}>
        Remove this entry from proposed draft
      </Button>
    </div>
  );
}
function History({ rows, currency }: { rows: Charge[]; currency: string }) {
  const [search, find] = useState(""),
    [offset, page] = useState(0);
  const matches = rows.filter((r) =>
    [r.number, r.status, r.issued_on, ...r.invoice_items.map((i) => i.description)].some((s) =>
      s.toLowerCase().includes(search.trim().toLowerCase()),
    ),
  );
  return (
    <div className="space-y-2">
      <h4 className="font-semibold">Invoice history · {matches.length} matching</h4>
      <input
        className="field w-full"
        type="search"
        aria-label="Search prior invoices"
        placeholder="Invoice number, date, status or line description"
        value={search}
        onChange={(e) => {
          find(e.target.value);
          page(0);
        }}
      />
      <p className="text-sm">
        Search filters this list only. The forecast covers all invoices in {currency}.
      </p>
      {matches.slice(offset, offset + 10).map((r) => (
        <details key={r.id} className="border-t py-2">
          <summary className="cursor-pointer">
            {r.number} · {r.issued_on} · {r.status} ·{" "}
            {formatBillingAmount(r.amount_cents, currency)}
          </summary>
          {r.invoice_items.length ? (
            r.invoice_items.map((i) => (
              <p key={i.position} className="break-words py-1 text-sm">
                {i.position + 1}. {i.description} ·{" "}
                {formatBillingAmount(i.line_total_cents, currency)} before tax ·{" "}
                {r.time_invoice_links.some((l) => l.position === i.position)
                  ? "Linked time"
                  : "No time allocation"}
              </p>
            ))
          ) : (
            <p>Line details unavailable. Check the original invoice.</p>
          )}
        </details>
      ))}
      <ProfilePages
        label="Invoices"
        offset={offset}
        size={10}
        shown={matches.slice(offset, offset + 10).length}
        total={matches.length}
        change={page}
      />
    </div>
  );
}
