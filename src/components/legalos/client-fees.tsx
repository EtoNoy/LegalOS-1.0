import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getClientFees } from "@/lib/legalos/client-fees.functions";
import { dateKeyAt } from "@/lib/legalos/scheduling";
import { useFirm } from "./firm-context";
import { useScheduleZone } from "./schedule-zone";

function amount(currency: string, cents: string) {
  const value = BigInt(cents);
  return (
    currency +
    " " +
    (value / 100n).toLocaleString("en-AU") +
    "." +
    String(value % 100n).padStart(2, "0")
  );
}

export function ClientFees({ clientId, matterId }: { clientId: string; matterId?: string }) {
  const { firm, role, userId } = useFirm();
  const firmId = firm?.id ?? "";
  const today = dateKeyAt(new Date(), useScheduleZone());
  const load = useServerFn(getClientFees);
  const permitted = role === "owner" || role === "solicitor";
  const balances = useQuery({
    queryKey: ["crm", firmId, "fees", userId, role, clientId, matterId ?? null, today],
    queryFn: ({ signal }) =>
      load({ data: { firmId, clientId, today, ...(matterId ? { matterId } : {}) }, signal }),
    enabled: permitted && !!firmId && !!clientId,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  if (!permitted || !firmId) return null;
  if (balances.isFetching || balances.isPending) return <div role="status">Checking fees…</div>;
  if (balances.isError)
    return (
      <div role="alert">
        Fees unavailable.{" "}
        <button type="button" className="text-link" onClick={() => void balances.refetch()}>
          Retry
        </button>
      </div>
    );
  const rows = balances.data;
  if (!rows.length)
    return (
      <div>
        <span>Fees outstanding</span>
        <strong>None</strong>
      </div>
    );
  return (
    <>
      <div>
        <span>Fees outstanding</span>
        {rows.map((row) => (
          <strong className="fee-value" key={row.currency}>
            {amount(row.currency, row.outstanding_cents)} · {row.open_invoices} open
          </strong>
        ))}
      </div>
      <div>
        <span>Fees overdue</span>
        {rows.map((row) => (
          <strong className="fee-value" key={row.currency}>
            {amount(row.currency, row.overdue_cents)} · {row.overdue_invoices} overdue
          </strong>
        ))}
      </div>
    </>
  );
}
