import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { loadReceivables } from "@/lib/legalos/receivables.functions";
import { accountRows, bands, reminder, sum, type Debt } from "@/lib/legalos/receivables";
import { decimalAmount, formatBillingAmount as money } from "@/lib/legalos/billing-decimal";
import { ProfilePages } from "./profile-pages";

type Props = {
  firmId: string;
  userId?: string | null;
  today: string;
  exportCsv: (name: string, headers: string[], rows: (string | number)[][]) => void;
};
export function Receivables(props: Props) {
  const [open, toggle] = useState(false);
  return (
    <section className="my-4 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Collections &amp; statements</h2>
          <p className="text-sm text-muted-foreground">
            Review aged debt, prepare client statements and draft payment reminders.
          </p>
        </div>
        <Button variant="outline" aria-expanded={open} onClick={() => toggle(!open)}>
          {open ? "Close report" : "Review receivables"}
        </Button>
      </div>
      {open && <Report {...props} />}
    </section>
  );
}
function Report({ firmId, userId, today, exportCsv }: Props) {
  const load = useServerFn(loadReceivables);
  const query = useQuery({
    queryKey: ["firm", firmId, "billing-summary", "receivables", userId, today],
    queryFn: ({ signal }) => load({ data: { firmId, today }, signal }),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const [code, choose] = useState("");
  const [band, filter] = useState(-1);
  const [search, find] = useState("");
  const [offset, page] = useState(0);
  const [selected, select] = useState("");
  const [feedback, say] = useState("");
  const [draft, edit] = useState<{ source: string; text: string } | null>(null);
  const [busy, working] = useState(false);
  const job = useRef<AbortController | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => () => job.current?.abort(), []);
  if (query.isError)
    return (
      <p role="alert">
        Complete balances unavailable. Check billing access, payment details and the 1,000 open
        invoice limit. <Button onClick={() => query.refetch()}>Retry report</Button>
      </p>
    );
  if (query.isPending || query.isFetching)
    return <p role="status">Checking accessible invoices and payments…</p>;
  const rows = query.data;
  const currencies = [...new Set(rows.map((r) => r.currency))].sort();
  const currency = currencies.find((c) => c === code) ?? currencies[0];
  const ledger = rows.filter((r) => r.currency === currency);
  const total = (items: Debt[]) => money(sum(items.map((r) => r.balance)), currency ?? "AUD");
  const matches = ledger.filter(
    (r) =>
      (band === -1 || band === r.band || (band === -2 && r.band >= 2)) &&
      [r.client, r.reference, r.number].some((v) =>
        v.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  const account =
    selected && currency && ledger.some((r) => r.clientId === selected)
      ? accountRows(ledger, selected, currency)
      : [];
  const client = account[0];
  const source = JSON.stringify(account);
  const text = draft?.source === source ? draft.text : "";
  function reset() {
    page(0);
    select("");
    edit(null);
    say("");
  }
  async function checked(action: () => void) {
    if (job.current) return;
    const controller = new AbortController();
    job.current = controller;
    working(true);
    say("");
    try {
      const latest = await load({ data: { firmId, today }, signal: controller.signal });
      controller.signal.throwIfAborted();
      if (JSON.stringify(latest) !== JSON.stringify(rows)) {
        reset();
        say("Balances changed. Review the refreshed report and try again.");
        void query.refetch();
        return;
      }
      action();
    } catch {
      if (!controller.signal.aborted) {
        reset();
        say("Action stopped. Check billing access or browser permissions and try again.");
        void query.refetch();
      }
    } finally {
      job.current = null;
      working(false);
    }
  }
  return (
    <div className="space-y-4 pt-4">
      <p className="text-sm">
        Current balances on {today} · Accessible open invoices across all pages · Oldest due first
      </p>
      <p role="status">{busy ? "Rechecking access and balances…" : feedback}</p>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          {!!currency && (
            <label>
              Currency
              <select
                className="field block"
                value={currency}
                onChange={(e) => {
                  choose(e.target.value);
                  reset();
                }}
              >
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          )}
          <Button
            variant="outline"
            onClick={() => {
              reset();
              void query.refetch();
            }}
          >
            Refresh report
          </Button>
        </div>
        {!currency ? (
          <p>No accessible open balances.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {["All outstanding", "All overdue", ...bands].map((name, i) => {
                const index = i === 0 ? -1 : i === 1 ? -2 : i - 2;
                const group = ledger.filter(
                  (r) => index === -1 || index === r.band || (index === -2 && r.band >= 2),
                );
                return (
                  <button
                    type="button"
                    key={name}
                    aria-pressed={band === index}
                    className="rounded-md border p-3 text-left aria-pressed:border-primary aria-pressed:bg-muted"
                    onClick={() => {
                      filter(index);
                      reset();
                    }}
                  >
                    <span className="text-sm">
                      {name} · {group.length}
                    </span>
                    <strong className="block break-words">{total(group)}</strong>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                className="field max-w-sm"
                type="search"
                aria-label="Search receivables"
                placeholder="Client, invoice or matter reference"
                value={search}
                onChange={(e) => {
                  find(e.target.value);
                  reset();
                }}
              />
              <span>
                {matches.length} matching · {total(matches)}
              </span>
              <Button
                variant="outline"
                disabled={!matches.length}
                onClick={() =>
                  checked(() =>
                    exportCsv(
                      "receivables-" + today + "-" + currency + ".csv",
                      [
                        "Report date",
                        "Client",
                        "Invoice",
                        "Matter reference",
                        "Issued",
                        "Due",
                        "Age",
                        "Currency",
                        "Billed",
                        "Paid",
                        "Outstanding",
                      ],
                      matches.map((r) => [
                        today,
                        r.client,
                        r.number,
                        r.reference,
                        r.issued,
                        r.due ?? "",
                        bands[r.band]!,
                        currency,
                        decimalAmount(r.total),
                        decimalAmount(r.paid),
                        decimalAmount(r.balance),
                      ]),
                    ),
                  )
                }
              >
                Export matches CSV
              </Button>
            </div>
            {client && (
              <div className="space-y-3 rounded-md border p-4">
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => select("")}>
                    Close statement
                  </Button>
                  <Button onClick={() => checked(() => printStatement(sheet.current!))}>
                    Print / save PDF
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!account.some((r) => r.band >= 2) || !!text}
                    onClick={() => checked(() => edit({ source, text: reminder(account, today) }))}
                  >
                    Draft overdue reminder
                  </Button>
                </div>
                <p className="text-sm">
                  Includes all visible {currency} balances for this client regardless of filters.
                  Verify the recipient and scope before sharing.
                </p>
                <div ref={sheet} className="overflow-auto">
                  <h2 className="font-semibold">{client.firm}</h2>
                  <h3>Open invoice statement · {today}</h3>
                  <p>
                    {client.client} · {currency}
                  </p>
                  <table className="my-3 w-full text-left text-sm">
                    <thead>
                      <tr>
                        {["Invoice", "Issued", "Due", "Billed", "Paid", "Balance"].map((h) => (
                          <th className="p-2" key={h}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {account.map((r) => (
                        <tr key={r.id} className="border-t">
                          {[
                            r.number,
                            r.issued,
                            r.due ?? "—",
                            decimalAmount(r.total),
                            decimalAmount(r.paid),
                            decimalAmount(r.balance),
                          ].map((v, i) => (
                            <td className="whitespace-nowrap p-2" key={i}>
                              {v}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <strong>
                    Outstanding {total(account)} · Overdue{" "}
                    {total(account.filter((r) => r.band >= 2))}
                  </strong>
                  <p>
                    Only the open invoices listed above are covered. Recent payments may still be
                    processing.
                  </p>
                </div>
                {draft?.source === source && (
                  <div>
                    <label>
                      Reminder draft · review before sending
                      <textarea
                        rows={10}
                        className="field w-full"
                        value={text}
                        onChange={(e) => edit({ source, text: e.target.value })}
                      />
                    </label>
                    <Button
                      disabled={!text.trim()}
                      onClick={() =>
                        checked(() => {
                          void navigator.clipboard.writeText(text).then(
                            () => say("Draft copied. Nothing sent."),
                            () => say("Clipboard unavailable. Select the draft and copy manually."),
                          );
                        })
                      }
                    >
                      Copy draft
                    </Button>
                    <Button variant="ghost" onClick={() => edit(null)}>
                      Discard draft
                    </Button>
                  </div>
                )}
              </div>
            )}
            <p className="text-sm">
              Choose a client to review their full statement. Changing filters or closing the report
              clears any draft.
            </p>
            <div className="overflow-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    {["Client", "Invoice", "Matter", "Due", "Days late", "Balance", ""].map((h) => (
                      <th key={h} className="p-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matches.slice(offset, offset + 25).map((r) => (
                    <tr key={r.id} className="border-t">
                      {[
                        r.client,
                        r.number,
                        r.reference || "—",
                        r.due ?? "—",
                        r.days ?? "—",
                        money(r.balance, r.currency),
                      ].map((v, i) => (
                        <td className="p-2" key={i}>
                          {v}
                        </td>
                      ))}
                      <td>
                        {r.clientId && (
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={"Statement for " + r.client + " from " + r.number}
                            onClick={() => {
                              select(r.clientId!);
                              edit(null);
                              say("");
                              requestAnimationFrame(() =>
                                sheet.current?.scrollIntoView?.({ block: "nearest" }),
                              );
                            }}
                          >
                            Statement
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ProfilePages
              label="Receivables"
              offset={offset}
              size={25}
              shown={matches.slice(offset, offset + 25).length}
              total={matches.length}
              change={page}
            />
          </>
        )}
      </fieldset>
    </div>
  );
}

function printStatement(sheet: HTMLElement) {
  const frame = document.createElement("iframe");
  frame.title = "Client statement print view";
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  document.body.append(frame);
  try {
    const doc = frame.contentDocument!;
    doc.title = "Open invoice statement";
    const style = doc.createElement("style");
    style.textContent =
      "body{font:11pt system-ui;color:#152d40;margin:2em}table{border-collapse:collapse;width:100%;margin:2em 0;font-size:9pt}td,th{padding:6pt 3pt;border-bottom:1px solid #bbb;text-align:left}td:nth-child(n+4),th:nth-child(n+4){text-align:right}tr{break-inside:avoid}h2{color:#125653}p,td{overflow-wrap:anywhere}";
    doc.head.append(style);
    doc.body.append(sheet.cloneNode(true));
    frame.contentWindow!.onafterprint = () => frame.remove();
    frame.contentWindow!.print();
  } finally {
    window.setTimeout(() => frame.remove(), 60000);
  }
}
