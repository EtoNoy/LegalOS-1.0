import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { it, vi, afterEach, expect } from "vitest";
vi.mock("./matter-requirements", () => ({
  MatterRequirementsPanel: () => <div data-testid="matter-requirements-panel" />,
}));
import { MatterPreparation } from "./matter-preparation";
afterEach(cleanup);
const props = {
  firmId: "00000000-0000-4000-8000-000000000001",
  communications: [],
  matter: {
    id: "00000000-0000-4000-8000-000000000002",
    title: "Client matter",
    reference: null,
    court: null,
    charges: null,
    bail_status: "n/a",
    legal_aid_status: "none",
    legal_aid_reference: null,
    responsible_user_id: null,
  },
  tasks: [],
  disclosures: [],
  evidence: [],
  parties: [],
  documents: [],
  members: [],
  events: [],
  availability: { disclosure: true, evidence: true, custody: true, parties: true },
  checkedAt: "2026-12-19T15:00:00Z",
  refreshing: false,
  refresh: vi.fn(),
  onNavigate: vi.fn(),
};
it("warns when loaded records cannot establish a clear task or disclosure list", () => {
  render(<MatterPreparation {...props} partial={["tasks", "disclosure"]} />);
  expect(screen.getByRole("alert")).toHaveTextContent("Partial snapshot");
  expect(screen.queryByText("No open tasks.")).toBeNull();
  expect(screen.queryByText("No outstanding disclosure requests.")).toBeNull();
  fireEvent.click(screen.getByText("Refresh"));
  expect(props.refresh).toHaveBeenCalled();
});
it("shows the local date and prevents printing while refreshing", () => {
  render(<MatterPreparation {...props} refreshing partial={[]} />);
  expect(screen.getByText(/Checked .*Australia\/Sydney/)).toHaveTextContent(/20 Dec/);
  expect(screen.getByText("Print snapshot").closest("button")).toBeDisabled();
});

it("keeps unrecorded opening information neutral rather than presenting it as failed readiness", () => {
  render(<MatterPreparation {...props} partial={[]} />);
  expect(screen.getByText("Matter information")).toBeTruthy();
  expect(screen.getByText(/not automatically overdue or missing/i)).toBeTruthy();
  expect(screen.queryByText("Administrative readiness")).toBeNull();
  expect(screen.queryByText(/Readiness checks/)).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getAllByText("Not yet recorded").length).toBeGreaterThan(0);
});

it("evaluates task deadlines against the preparation snapshot time", () => {
  const task = {
    id: "task-1",
    title: "Review disclosure",
    due_at: "2026-12-19T14:00:00.000Z",
    completed: false,
    assignee_id: null,
  };
  render(<MatterPreparation {...props} tasks={[task]} partial={[]} />);
  expect(screen.getByText("Overdue tasks").parentElement).toHaveTextContent("1");
  expect(screen.getByText("Review disclosure").nextElementSibling).toHaveTextContent("OVERDUE");
});

it("does not mark a task overdue before its recorded due instant", () => {
  const task = {
    id: "task-2",
    title: "Confirm client instructions",
    due_at: "2026-12-19T16:00:00.000Z",
    completed: false,
    assignee_id: null,
  };
  render(<MatterPreparation {...props} tasks={[task]} partial={[]} />);
  expect(screen.getByText("Overdue tasks").parentElement).toHaveTextContent("0");
  expect(screen.getByText("Confirm client instructions").nextElementSibling).not.toHaveTextContent("OVERDUE");
});

it("includes the persistent tracked-requirements workspace", () => {
  render(<MatterPreparation {...props} partial={[]} />);
  expect(screen.getByTestId("matter-requirements-panel")).toBeTruthy();
});
