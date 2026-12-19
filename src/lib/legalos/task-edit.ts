import { z } from "zod";

// Preserve the exact Postgres microseconds and offset in the optimistic lock.
const edit = z.object({
  firmId: z.uuid(),
  taskId: z.uuid(),
  expectedUpdatedAt: z.iso.datetime({ offset: true }),
  assigneeId: z.union([z.uuid(), z.literal("")]),
});

export const taskEditSchema = z.discriminatedUnion("action", [
  edit.extend({ action: z.literal("assign") }).strict(),
  edit
    .extend({
      action: z.literal("edit"),
      title: z.string().trim().min(1).max(200),
      matterId: z.union([z.uuid(), z.literal("")]),
      dueAt: z.union([z.iso.datetime({ offset: true }), z.literal("")]),
    })
    .strict(),
]);

export function taskChanges(input: z.infer<typeof taskEditSchema>) {
  const assignment = { assignee_id: input.assigneeId || null };
  if (input.action === "assign") return assignment;
  return {
    ...assignment,
    title: input.title,
    matter_id: input.matterId || null,
    due_at: input.dueAt || null,
  };
}
