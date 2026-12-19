import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { attachFirmSession } from "./auth-attachment";
import { loadFirmMemberDirectory } from "./member-directory";
import { review } from "./practice-review";
import { scheduleZone } from "./scheduling";
import { Temporal } from "@js-temporal/polyfill";

export const loadPracticeReview = createServerFn({ method: "POST" })
  .middleware([attachFirmSession, requireSupabaseAuth])
  .validator((input) =>
    z
      .strictObject({
        firmId: z.uuid(),
        zone: z
          .string()
          .max(100)
          .refine((v) => scheduleZone(v) === v),
        days: z.union([z.literal(7), z.literal(14), z.literal(30)]),
      })
      .parse(input),
  )
  .handler(async ({ data: { firmId, zone, days }, context: { supabase: db } }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const access = async () => {
      const check = await db.rpc("is_firm_member", { _firm: firmId });
      if (check.error || !check.data) throw Error("Membership unavailable.");
    };
    await access();
    const now = new Date().toISOString();
    const end = Temporal.Instant.from(now)
      .toZonedDateTimeISO(zone)
      .toPlainDate()
      .add({ days })
      .toZonedDateTime(zone)
      .toInstant()
      .toString();
    const exact = { count: "exact" as const };
    async function complete<T>(
      q: PromiseLike<{ data: T[] | null; count: number | null; error: unknown }>,
    ) {
      const r = await q;
      if (r.error || !r.data || r.data.length !== r.count)
        throw Error("Complete practice review unavailable.");
      return r.data;
    }
    const [matters, tasks, events, requests, directory] = await Promise.all([
      complete(
        db
          .from("matters")
          .select("id,title,reference,responsible_user_id", exact)
          .eq("firm_id", firmId)
          .neq("status", "closed")
          .order("id")
          .limit(1000),
      ),
      complete(
        db
          .from("tasks")
          .select("id,matter_id,title,due_at,assignee_id,matters!inner(status)", exact)
          .eq("firm_id", firmId)
          .eq("completed", false)
          .neq("matters.status", "closed")
          .order("id")
          .limit(1000),
      ),
      complete(
        db
          .from("matter_events")
          .select("id,matter_id,title,kind,starts_at,matters!inner(status)", exact)
          .eq("firm_id", firmId)
          .eq("status", "scheduled")
          .neq("matters.status", "closed")
          .lt("starts_at", end)
          .order("id")
          .limit(1000),
      ),
      complete(
        db
          .from("matter_disclosure_items")
          .select("id,matter_id,title,due_on,status,matters!inner(status)", exact)
          .eq("firm_id", firmId)
          .in("status", ["requested", "part_received"])
          .neq("matters.status", "closed")
          .order("id")
          .limit(1000),
      ),
      loadFirmMemberDirectory(db, firmId),
    ]);
    await access();
    const members = directory
      .filter((d) => d.status === "active")
      .map((d) => ({
        id: d.user_id,
        name: d.full_name || d.email || d.role + " " + d.user_id.slice(0, 8),
      }));
    return { members, now, ...review(matters, tasks, events, requests, members, zone, now, days) };
  });
