import { describe, expect, it } from "vitest";
import { taskChanges, taskEditSchema } from "./task-edit";

const assignment = {
  action: "assign",
  firmId: crypto.randomUUID(),
  taskId: crypto.randomUUID(),
  assigneeId: crypto.randomUUID(),
  expectedUpdatedAt: "2026-12-19T04:05:06.123456+00:00",
};

describe("task write payloads", () => {
  it("preserves exact Postgres precision and patches only the assignee", () => {
    const input = taskEditSchema.parse(assignment);
    expect(input.expectedUpdatedAt).toBe(assignment.expectedUpdatedAt);
    expect(taskChanges(input)).toStrictEqual({ assignee_id: assignment.assigneeId });
    expect(taskChanges(taskEditSchema.parse({ ...input, assigneeId: "" }))).toStrictEqual({
      assignee_id: null,
    });
  });
  it("rejects incomplete locks and attempts to submit unrelated fields", () => {
    for (const change of [
      { expectedUpdatedAt: undefined },
      { expectedUpdatedAt: "today" },
      { title: "stale" },
      { completed: false },
      { assigneeId: "bad" },
    ]) {
      expect(taskEditSchema.safeParse({ ...assignment, ...change }).success).toBe(false);
    }
  });
  it("retains seconds and offsets on unchanged deadlines when editing a title", () => {
    const dueAt = "2026-10-04T03:30:59.123456+11:00";
    const edit = taskEditSchema.parse({
      ...assignment,
      action: "edit",
      matterId: "",
      title: " Prepare ",
      dueAt,
    });
    expect(taskChanges(edit)).toEqual({
      assignee_id: assignment.assigneeId,
      title: "Prepare",
      matter_id: null,
      due_at: dueAt,
    });
  });
});
