import { expect, it } from "vitest";
import { matchesDue, outstandingByCurrency } from "./invoice-followup";
const bill = { currency: "AUD", due_on: "2028-02-29", status: "issued", balance: 103 };
it("uses calendar days including leap days and exact cutoffs", () => {
  const matches = (date: string, filter: string) => matchesDue(bill, 103, date, filter);
  expect(matches("2028-02-29", "today")).toBe(true);
  expect(matches("2028-02-29", "week")).toBe(false);
  expect(matches("2028-02-22", "week")).toBe(true);
  expect(matches("2028-02-21", "week")).toBe(false);
  expect(matches("2028-03-29", "late")).toBe(false);
  expect(matches("2028-03-30", "late")).toBe(true);
  expect(matchesDue({ ...bill, due_on: null }, 103, "2028-02-29", "missing")).toBe(true);
});
it("counts only collectible balances and keeps currencies distinct", () => {
  const rows = [
    bill,
    { ...bill, status: "partially_paid", balance: 24 },
    { ...bill, currency: "USD" },
    ...["void", "draft", "paid"].map((status) => ({ ...bill, status })),
  ];
  expect(outstandingByCurrency(rows, (b) => b.balance)).toEqual([
    ["AUD", 127],
    ["USD", 103],
  ]);
  expect(matchesDue(bill, 0, bill.due_on, "today")).toBe(false);
});
