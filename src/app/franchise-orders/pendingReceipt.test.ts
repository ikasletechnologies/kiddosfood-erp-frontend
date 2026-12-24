import { expect, test } from "vitest";
import { pendingReceipt } from "./pendingReceipt";

test("only unconfirmed branch payments appear in the HQ preview", () => {
  expect(pendingReceipt({ payments: [
    { paidAmount: 100, approvedBy: "HQ" },
    { paidAmount: 49.9, approvedBy: null },
    { paidAmount: "0.10", approvedBy: null },
  ] })).toBe(50);
  expect(pendingReceipt({})).toBe(0);
});
