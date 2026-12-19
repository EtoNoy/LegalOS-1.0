import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { searchClientMatters } from "@/lib/legalos/crm.functions";
import { Button } from "@/components/ui/button";
import { ProfilePages } from "./profile-pages";

type Result = Awaited<ReturnType<typeof searchClientMatters>>;
type Choice = Result["records"][number];
type Props = { firmId: string; clientId: string; choose: (item: Choice) => void; action: string };

export function ClientMatterFinder(props: Props) {
  return <Finder key={props.firmId + props.clientId} {...props} />;
}
function Finder({ firmId, clientId, choose, action }: Props) {
  const load = useServerFn(searchClientMatters);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<import("@/lib/legalos/crm-utils").ClientMatterStatusFilter>("all");
  const [page, setPage] = useState<Result & { offset: number }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDetailsElement>(null);
  useEffect(() => () => pending.current?.abort(), []);
  function reset() {
    pending.current?.abort();
    setPage(undefined);
    setError("");
    setBusy(false);
  }
  async function run(offset: number) {
    reset();
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    try {
      const result = await load({
        data: { firmId, clientId, offset, status, search },
        signal: request.signal,
      });
      if (!request.signal.aborted) setPage({ ...result, offset });
    } catch (e) {
      if (!request.signal.aborted) setError(e instanceof Error ? e.message : "Search unavailable.");
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  return (
    <details
      ref={panel}
      className="my-3 rounded-md border border-border p-3"
      onToggle={(e) => {
        if (!e.currentTarget.open) reset();
      }}
    >
      <summary className="cursor-pointer font-medium">Find a matter across all pages</summary>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1">
          Title, reference or practice area
          <input
            className="field"
            maxLength={100}
            value={search}
            onChange={(e) => {
              reset();
              setSearch(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void run(0);
              }
            }}
          />
        </label>
        <label>
          Status
          <select
            className="select-field"
            value={status}
            onChange={(e) => {
              reset();
              setStatus(e.target.value as typeof status);
            }}
          >
            {["all", "open", "new", "in_progress", "awaiting_client", "in_review", "closed"].map(
              (s) => (
                <option key={s} value={s}>
                  {s === "open" ? "All open" : s.replaceAll("_", " ")}
                </option>
              ),
            )}
          </select>
        </label>
        <Button type="button" size="sm" disabled={busy} onClick={() => void run(0)}>
          {busy ? "Searching…" : "Search all"}
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {page && (
        <>
          <p role="status" className="my-2 text-sm">
            {page.total} matching matters
          </p>
          {page.records.map((item) => (
            <div
              className="flex items-center justify-between gap-3 border-t border-border py-2"
              key={item.id}
            >
              <div className="min-w-0 break-words">
                <strong>
                  {item.reference ? item.reference + " · " : ""}
                  {item.title}
                </strong>
                <p className="text-sm">
                  {item.practice_area} · {item.status.replaceAll("_", " ")}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  reset();
                  if (panel.current) panel.current.open = false;
                  choose(item);
                }}
              >
                {action}
              </Button>
            </div>
          ))}
          <ProfilePages
            label="Matches"
            offset={page.offset}
            size={20}
            shown={page.records.length}
            total={page.total}
            change={run}
          />
        </>
      )}
    </details>
  );
}

export function RelatedMatter({
  firmId,
  clientId,
  matters,
  value,
  change,
  required = false,
}: Omit<Props, "choose" | "action"> & {
  matters: Pick<Choice, "id" | "reference" | "title">[];
  value: string;
  change: (value: string) => void;
  required?: boolean;
}) {
  const [extra, setExtra] = useState<Choice>();
  const options =
    extra && !matters.some((item) => item.id === extra.id) ? [extra, ...matters] : matters;
  return (
    <>
      <label>
        Related matter{!required ? " (optional)" : ""}
        <select
          className="select-field"
          required={required}
          ref={(node) =>
            node?.setCustomValidity(
              value && !options.some((item) => item.id === value)
                ? "Reselect the matter before saving."
                : "",
            )
          }
          value={value}
          onChange={(e) => change(e.target.value)}
        >
          <option value="">{required ? "Choose a matter" : "General client activity"}</option>
          {value && !options.some((item) => item.id === value) && (
            <option value={value} disabled>
              Reselect matter
            </option>
          )}
          {options.map((item) => (
            <option key={item.id} value={item.id}>
              {item.reference ? item.reference + " — " : ""}
              {item.title}
            </option>
          ))}
        </select>
      </label>
      <ClientMatterFinder
        firmId={firmId}
        clientId={clientId}
        action="Select"
        choose={(item) => {
          setExtra(item);
          change(item.id);
        }}
      />
    </>
  );
}
