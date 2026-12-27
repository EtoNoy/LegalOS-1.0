import { useState, useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useScheduleZone } from "./schedule-zone";
import { deadlineInstant } from "@/lib/legalos/scheduling";
import { evidenceTask, evidenceAssignees } from "@/lib/legalos/ai/search.functions";
export type Assignment = (sourceId: string, title: string) => void;
export function EvidenceTask({
  firmId,
  matterId,
  source,
  initial,
  close,
}: {
  firmId: string;
  matterId: string;
  source: { label: string; version: string; generation: string; ordinal: number };
  initial: string;
  close: () => void;
}) {
  const [title, setTitle] = useState(initial.slice(0, 200));
  const [due, setDue] = useState("");
  const zone = useScheduleZone(!!due);
  const [assignee, assign] = useState("");
  const [task] = useState(() => crypto.randomUUID());
  const [status, setStatus] = useState("");
  const [members, setMembers] = useState<{ id: string; name: string }[]>([]);
  const [busy, wait] = useState(false);
  const [done, finish] = useState(false);
  const lock = useRef(false);
  const cache = useQueryClient();
  const save = useServerFn(evidenceTask),
    list = useServerFn(evidenceAssignees);
  useEffect(() => {
    const ctl = new AbortController();
    void list({ data: { firmId, matterId }, signal: ctl.signal })
      .then((v) => {
        if (!ctl.signal.aborted) setMembers(v);
      })
      .catch(() => {
        if (!ctl.signal.aborted) setStatus("Unable to load assignees. Check matter access.");
      });
    return () => ctl.abort();
  }, [list, firmId, matterId]);
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
    >
      <DialogContent>
        <DialogTitle>{done ? "Task created" : "Assign evidence review"}</DialogTitle>
        <DialogDescription>{source.label}</DialogDescription>
        {done ? (
          <>
            <p>Saved to this matter. Open Tasks to follow up or view the cited version.</p>
            <Button onClick={close}>Done</Button>
          </>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (lock.current) return;
              lock.current = true;
              wait(true);
              setStatus("");
              try {
                let instant: string | null;
                try {
                  instant = deadlineInstant(due, zone) || null;
                } catch {
                  setStatus("Choose a valid local deadline.");
                  return;
                }
                await save({
                  data: {
                    firmId,
                    matterId,
                    version: source.version,
                    generation: source.generation,
                    ordinal: source.ordinal,
                    task,
                    title,
                    assignee,
                    due: instant,
                  },
                });
                finish(true);
                void cache.invalidateQueries({ queryKey: ["firm", firmId] });
                void cache.invalidateQueries({ queryKey: ["crm", firmId] });
              } catch {
                setStatus(
                  "Could not confirm creation. Check Tasks, assignment, access and source freshness before retrying.",
                );
              } finally {
                lock.current = false;
                wait(false);
              }
            }}
          >
            <label>
              Task description
              <input
                className="field w-full"
                disabled={busy}
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              Assign to
              <select
                required
                disabled={busy}
                className="field w-full"
                value={assignee}
                onChange={(e) => assign(e.target.value)}
              >
                <option value="">Choose an owner or solicitor</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Deadline ({zone}, optional)
              <input
                type="datetime-local"
                className="field w-full"
                disabled={busy}
                value={due}
                onChange={(e) => setDue(e.target.value)}
              />
            </label>
            <p className="text-sm">
              Matter access is checked when you assign. Keep sensitive details out of the task
              title.
            </p>
            {status && <p role="alert">{status}</p>}
            <Button disabled={busy || !title.trim() || !assignee}>
              {busy ? "Saving…" : "Create linked task"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
