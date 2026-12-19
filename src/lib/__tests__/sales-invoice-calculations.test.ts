import { describe, expect, it } from "vitest";
import { calculateSalesInvoiceLine, displayPrice, rateWithoutTax } from "../sales-invoice-calculations";

describe("sales invoice calculations", () => {
  it("matches the server's per-line discount and tax rounding", () => {
    expect(calculateSalesInvoiceLine({ qty: 3, rate: 33.335, discountPct: 7.5, taxPct: 18 })).toEqual({
      discAmt: 7.5,
      taxAmt: 16.65,
      amount: 109.16,
    });
  });

  it("keeps totals based on the tax-exclusive rate in either display mode", () => {
    const line = { qty: 2, rate: 99.999, discountPct: 5, taxPct: 12 };
    const before = calculateSalesInvoiceLine(line);
    const shownWithTax = displayPrice(line.rate, line.taxPct, true);
    expect(shownWithTax).toBe(112);
    expect(calculateSalesInvoiceLine(line)).toEqual(before);
  });

  it("round-trips a typed tax-inclusive price while retaining the exclusive precision", () => {
    const exclusive = rateWithoutTax(105, 5, true);
    expect(exclusive).toBe(100);
    expect(displayPrice(exclusive, 5, true)).toBe(105);

    const repeating = rateWithoutTax(118.01, 18, true);
    expect(displayPrice(repeating, 18, true)).toBe(118.01);
    expect(repeating).not.toBe(Number(repeating.toFixed(2)));
  });
});
