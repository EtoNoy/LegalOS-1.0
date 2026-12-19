import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCustodyPage } from "@/lib/legalos/evidence.functions";
import { custodyEventLabel } from "@/lib/legalos/evidence-utils";
import { ProfilePages } from "./profile-pages";

type Props = { firmId: string; matterId: string; evidenceId: string; zone: string };
export function CustodyHistory(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)} className="mt-3">
      <summary className="cursor-pointer text-sm">View handling history for this item</summary>
      {open && <HistoryPage key={props.firmId + props.matterId + props.evidenceId} {...props} />}
    </details>
  );
}
function HistoryPage({ firmId, matterId, evidenceId, zone }: Props) {
  const [offset, setOffset] = useState(0);
  const load = useServerFn(getCustodyPage);
  const query = useQuery({
    queryKey: ["firm", firmId, "matter-evidence", matterId, "custody", evidenceId, offset],
    queryFn: ({ signal }) => load({ data: { firmId, matterId, evidenceId, offset }, signal }),
    gcTime: 0,
    retry: false,
  });
  if (query.isPending) return <p role="status">Loading handling history…</p>;
  if (query.isError)
    return (
      <p role="alert">
        History unavailable.{" "}
        <button type="button" onClick={() => (offset ? setOffset(0) : void query.refetch())}>
          {offset ? "Return to first page" : "Retry"}
        </button>
      </p>
    );
  const { records, total } = query.data;
  return (
    <>
      <p className="muted-copy">
        {total ? total + " handling events" : "No handling events recorded yet."}
      </p>
      <ProfilePages
        label="Events"
        offset={offset}
        shown={records.length}
        size={50}
        total={total}
        change={setOffset}
      />
      <ol className="mt-3 space-y-2">
        {records.map((event) => (
          <li className="border-l-2 pl-3 text-sm" key={event.id}>
            <strong>{custodyEventLabel(event.event_type)}</strong>
            <p>
              {new Date(event.occurred_at).toLocaleString("en-AU", {
                timeZone: zone,
                timeZoneName: "short",
              })}
              {event.from_person && " · From " + event.from_person}
              {event.to_person && " · To " + event.to_person}
              {event.location && " · " + event.location}
            </p>
            {event.notes && <p className="whitespace-pre-wrap">{event.notes}</p>}
          </li>
        ))}
      </ol>
    </>
  );
}
