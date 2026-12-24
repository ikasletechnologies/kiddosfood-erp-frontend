import { expect, test } from "vitest";
import { drawerTotals } from "./drawer";

test("only cash refunds reduce expected drawer cash", () => {
  const sale = { openingCash: 100, cashTotal: 1000, countedCash: 900 };
  expect(drawerTotals({ ...sale, cashRefundTotal: 200 })).toEqual({ expected: 900, variance: 0 });
  expect(drawerTotals({ ...sale, cashRefundTotal: 0 })).toEqual({ expected: 1100, variance: -200 });
  expect(drawerTotals(sale)).toBeNull();
});
