import { strict as assert } from "node:assert";
import { test } from "node:test";
import { getCreditStatus } from "../src/lib/credit";

test("credit status uses the local due date and outstanding balance", () => {
  const now = new Date(2026, 11, 21, 12);
  assert.equal(getCreditStatus({ creditDueDate: "2026-12-20", creditBalance: "100.00" }, now), "Overdue");
  assert.equal(getCreditStatus({ creditDueDate: "2026-12-21", creditBalance: 100 }, now), "Outstanding");
  assert.equal(getCreditStatus({ creditDueDate: "2026-12-19", creditBalance: "0.00" }, now), "Settled");
  assert.equal(getCreditStatus({ creditDueDate: null, creditBalance: null }, now), null);
  assert.equal(getCreditStatus({ creditDueDate: "2026-12-20", creditBalance: null }, now), null);
});
