import { useEffect, useRef, useState } from "react";
import { Temporal } from "@js-temporal/polyfill";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { ProfilePages } from "./profile-pages";
import { loadChronology } from "@/lib/legalos/chronology.functions";
import { chronologyCsv } from "@/lib/legalos/chronology";
import { addClientActivity } from "@/lib/legalos/crm.functions";
import { deadlineInstant, wallInput } from "@/lib/legalos/scheduling";

type Scope = { firmId: string; clientId: string; matterId: string; zone: string };
export function MatterChronology(scope: Scope) {
  const { zone, firmId } = scope;
  const load = useServerFn(loadChronology);
  const add = useServerFn(addClientActivity);
  const cache = useQueryClient();
  const [today] = useState(() => Temporal.Now.plainDateISO(zone));
  const [range, apply] = useState({
    from: today.subtract({ days: 90 }).toString(),
    to: today.add({ days: 30 }).toString(),
  });
  const [from, start] = useState(range.from),
    [to, end] = useState(range.to);
  const [term, find] = useState(""),
    [kind, filter] = useState(""),
    [offset, page] = useState(0);
  const [reverse, flip] = useState(false);
  const [selected, choose] = useState<string[]>([]);
  const [feedback, say] = useState("");
  const [exporting, busy] = useState(false);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  const data = { ...scope, ...range };
  const query = useQuery({
    queryKey: ["crm", firmId, "chronology", data],
    queryFn: ({ signal }) => load({ data, signal }),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const rows = query.data?.rows ?? [];
  const matches = rows.filter(
    (r) =>
      (!kind || r.kind === kind) &&
      [r.title, r.detail, r.kind, r.day].some((v) =>
        v.toLowerCase().includes(term.trim().toLowerCase()),
      ),
  );
  if (reverse) matches.reverse();
  const visible = matches.slice(offset, offset + 30);
  const picked = new Set(selected);
  const chosen = rows.filter((r) => picked.has(JSON.stringify(r)));
  const stale = selected.length !== chosen.length;
  function clear() {
    page(0);
    choose([]);
    filter("");
    find("");
    say("");
  }
  async function download() {
    if (job.current || !chosen.length || stale) return;
    const controller = new AbortController();
    job.current = controller;
    busy(true);
    say("");
    try {
      const fresh = await load({ data, signal: controller.signal });
      controller.signal.throwIfAborted();
      if (JSON.stringify(fresh) !== JSON.stringify(query.data)) {
        say("Records changed. Review the updated chronology before exporting again.");
        choose([]);
        void query.refetch();
        return;
      }
      const csv = chronologyCsv(
        chosen,
        zone,
        [fresh.matter.reference, fresh.matter.title].filter(Boolean).join(" / "),
      );
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
      );
      link.download = "chronology-" + range.from + "-" + range.to + ".csv";
      try {
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }
      say("Download requested. Store the confidential CSV securely.");
    } catch {
      if (!controller.signal.aborted) {
        say("Export blocked. Check access and refresh.");
        void query.refetch();
      }
    } finally {
      job.current = null;
      busy(false);
    }
  }
  const [note, show] = useState(false),
    [subject, title] = useState(""),
    [body, write] = useState(""),
    [at, date] = useState("");
  const [saving, save] = useState(false),
    [notice, tell] = useState("");
  const pending = useRef(false);
  async function record() {
    if (pending.current) return;
    let occurredAt;
    try {
      occurredAt = deadlineInstant(at, zone);
    } catch {
      tell("Choose an unambiguous local date and time.");
      return;
    }
    if (!occurredAt || Date.parse(occurredAt) > Date.now()) {
      tell("File notes must be dated now or earlier.");
      return;
    }
    pending.current = true;
    save(true);
    tell("");
    try {
      await add({
        data: {
          firmId,
          clientId: scope.clientId,
          matterId: scope.matterId,
          channel: "internal_note",
          subject,
          body,
          occurredAt,
        },
      });
      title("");
      write("");
      show(false);
      tell(
        "Note saved in Activity." +
          (at.slice(0, 10) < range.from || at.slice(0, 10) > range.to
            ? " Its date is outside this report."
            : ""),
      );
      void cache.invalidateQueries({ queryKey: ["crm", firmId] });
      void cache.invalidateQueries({ queryKey: ["firm", firmId, "communications"] });
    } catch {
      tell("Save could not be confirmed. Check Activity before retrying.");
    } finally {
      pending.current = false;
      save(false);
    }
  }
  return (
    <section className="profile-section space-y-4">
      <div className="section-heading">
        <div>
          <h2>Matter chronology</h2>
          <p>
            Recorded dates in {zone}. Date-only entries appear before timed events. Status reflects
            the current record.
          </p>
        </div>
        <Button
          disabled={saving}
          onClick={() => {
            if (!at) date(wallInput(new Date().toISOString(), zone));
            show(!note);
          }}
        >
          {note ? "Hide draft" : "Add file note"}
        </Button>
      </div>
      {note && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void record();
          }}
        >
          <fieldset disabled={saving} className="form-stack rounded-md border p-4">
            <p>
              Internal note visible to authorised staff in Activity. Only the subject appears in the
              chronology. Leaving this tab clears unsaved text.
            </p>
            <label>
              Occurred in {zone}
              <input
                className="field"
                type="datetime-local"
                required
                value={at}
                onChange={(e) => date(e.target.value)}
              />
            </label>
            <label>
              Subject
              <input
                className="field"
                required
                maxLength={200}
                value={subject}
                onChange={(e) => title(e.target.value)}
              />
            </label>
            <label>
              File note
              <textarea
                className="field"
                required
                rows={4}
                maxLength={10000}
                value={body}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <Button type="submit" disabled={!subject.trim() || !body.trim()}>
              {saving ? "Saving…" : "Save file note"}
            </Button>
          </fieldset>
        </form>
      )}
      <p role="status">{notice}</p>
      <fieldset disabled={exporting} className="min-w-0 space-y-4">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            clear();
            if (range.from === from && range.to === to) void query.refetch();
            else apply({ from, to });
          }}
        >
          <label>
            From
            <input
              className="field block"
              type="date"
              required
              value={from}
              max={to}
              onChange={(e) => start(e.target.value)}
            />
          </label>
          <label>
            Through
            <input
              className="field block"
              type="date"
              required
              value={to}
              min={from}
              onChange={(e) => end(e.target.value)}
            />
          </label>
          <Button type="submit">Load dates</Button>
        </form>
        <p role="status">{exporting ? "Rechecking access and records…" : feedback}</p>
        {query.isError ? (
          <p role="alert">
            Unable to load the complete range. Check access or narrow the dates to at most 500
            entries per event type.
          </p>
        ) : query.isFetching || query.isPending ? (
          <p>Loading chronology…</p>
        ) : (
          <>
            <p>
              {rows.length} events · {range.from} to {range.to} · Undated events and message bodies
              excluded
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="search"
                className="field max-w-sm"
                aria-label="Search chronology"
                placeholder="Title, date, exhibit or status"
                value={term}
                onChange={(e) => {
                  find(e.target.value);
                  page(0);
                }}
              />
              <select
                className="select-field"
                aria-label="Event type"
                value={kind}
                onChange={(e) => {
                  filter(e.target.value);
                  page(0);
                }}
              >
                <option value="">All event types</option>
                {[...new Set([...rows.map((r) => r.kind), kind])]
                  .filter(Boolean)
                  .sort()
                  .map((k) => (
                    <option key={k}>{k}</option>
                  ))}
              </select>
              <Button
                variant="outline"
                onClick={() => {
                  flip(!reverse);
                  page(0);
                }}
              >
                {reverse ? "Oldest first" : "Newest first"}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                disabled={!matches.length}
                onClick={() => choose(matches.map((r) => JSON.stringify(r)))}
              >
                Select only matches ({matches.length})
              </Button>
              <Button variant="ghost" onClick={() => choose([])}>
                Clear selection
              </Button>
              <Button disabled={stale || !chosen.length} onClick={download}>
                Export selected CSV ({chosen.length})
              </Button>
            </div>
            <p className="text-sm">
              Selections persist across filters. Export always runs oldest first. Review sensitive
              subjects before sharing.
            </p>
            {!!chosen.length && (
              <details className="rounded-md border p-3">
                <summary className="cursor-pointer">
                  Review selection across all pages ({chosen.length})
                </summary>
                <div className="max-h-80 overflow-auto">
                  {chosen.map((r) => (
                    <div
                      key={r.key}
                      className="flex items-center justify-between gap-3 border-b py-2"
                    >
                      <span className="break-words">
                        {r.day} {r.time} · {r.kind} · {r.title} {r.detail}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={"Remove " + r.title}
                        onClick={() => choose(selected.filter((id) => id !== JSON.stringify(r)))}
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                </div>
              </details>
            )}
            {stale && (
              <p role="alert">Selected records changed. Clear and repeat your selection.</p>
            )}
            {!matches.length && <p>No events match these dates and filters.</p>}
            {visible.map((r, i) => (
              <div key={r.key}>
                {visible[i - 1]?.day !== r.day && (
                  <h3 className="rounded-md bg-muted p-2 font-semibold">{r.day}</h3>
                )}
                <label className="flex cursor-pointer items-start gap-3 border-b p-3">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={picked.has(JSON.stringify(r))}
                    onChange={(e) => {
                      const id = JSON.stringify(r);
                      choose(
                        e.target.checked ? [...selected, id] : selected.filter((v) => v !== id),
                      );
                    }}
                  />
                  <span className="min-w-0 break-words">
                    <small>
                      {r.time || "Date only"} · {r.kind}
                    </small>
                    <strong className="block">{r.title}</strong>
                    {r.detail}
                  </span>
                </label>
              </div>
            ))}
            <ProfilePages
              label="Events"
              offset={offset}
              shown={visible.length}
              size={30}
              total={matches.length}
              change={page}
            />
          </>
        )}
      </fieldset>
    </section>
  );
}
