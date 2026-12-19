import { useState, useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { getReconciliation } from "@/lib/legalos/reconciliation.functions";
import { compareAmount, reportRequest } from "@/lib/legalos/reconciliation";
import { formatBillingAmount } from "@/lib/legalos/billing-decimal";
import { dateKeyAt } from "@/lib/legalos/scheduling";
import { useScheduleZone } from "./schedule-zone";

type Props = {
  firmId: string;
  exportCsv: (filename: string, headers: string[], rows: string[][]) => void;
};
export function Reconciliation({ firmId, exportCsv }: Props) {
  const zone = useScheduleZone();
  const [from, setFrom] = useState(() => dateKeyAt(new Date(), zone));
  const [to, setTo] = useState(from);
  const [report, setReport] = useState<Awaited<ReturnType<typeof getReconciliation>>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const load = useServerFn(getReconciliation);
  function clear() {
    pending.current?.abort();
    setReport(undefined);
    setBusy(false);
    setError("");
  }
  async function run(download: boolean) {
    clear();
    const args = reportRequest.safeParse({ firmId, from, to });
    if (!args.success) {
      setError("Choose a valid range of up to 31 days.");
      return;
    }
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    try {
      const result = await load({ data: args.data, signal: request.signal });
      request.signal.throwIfAborted();
      setReport(result);
      if (download && result.records.length)
        exportCsv(
          "payments-" + from + "-" + to + ".csv",
          ["Paid on", "Payment reference", "Invoice", "Method", "Currency", "Amount"],
          result.records,
        );
    } catch (e) {
      if (!request.signal.aborted) setError(e instanceof Error ? e.message : "Report unavailable.");
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  return (
    <details
      className="border-b border-border p-4"
      onToggle={(e) => {
        if (!e.currentTarget.open) clear();
      }}
    >
      <summary className="cursor-pointer font-medium">Reconcile payments by date</summary>
      <p className="my-2 text-sm">
        Includes all accessible payments by date received, independent of register search. Up to 31
        days and 1,000 payments. Statement amounts stay on this device and clear on refresh or
        export.
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(false);
        }}
      >
        <label>
          From
          <input
            required
            className="field"
            type="date"
            value={from}
            onChange={(e) => {
              clear();
              setFrom(e.target.value);
            }}
          />
        </label>
        <label>
          Through
          <input
            required
            className="field"
            type="date"
            min={from}
            value={to}
            onChange={(e) => {
              clear();
              setTo(e.target.value);
            }}
          />
        </label>
        <Button disabled={busy} type="submit">
          {busy ? "Checking…" : "Run report"}
        </Button>
        <Button disabled={busy} type="button" variant="outline" onClick={() => void run(true)}>
          Refresh and export CSV
        </Button>
      </form>
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          <p className="my-3" role="status">
            {report.records.length} payments. Compare gross receipts before fees. No payment records
            are changed.
          </p>
          {report.groups.map((group) => (
            <Comparison key={group.currency + group.method} {...group} />
          ))}
        </>
      )}
    </details>
  );
}

function Comparison({
  currency,
  method,
  cents,
  count,
}: {
  currency: string;
  method: string;
  cents: number;
  count: number;
}) {
  const [amount, setAmount] = useState("");
  const label = currency + " " + method.replaceAll("_", " ");
  return (
    <div className="flex flex-wrap items-center gap-4 border-t border-border py-2 text-sm">
      <strong className="min-w-40">
        {label} ({count})
      </strong>
      <span>{formatBillingAmount(cents, currency)}</span>
      <label>
        Statement amount
        <input
          className="field"
          aria-label={label + " statement amount"}
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <output>{compareAmount(amount, cents)}</output>
    </div>
  );
}
