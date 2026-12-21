import { describe, expect, it } from "vitest";
import { calculateSalesInvoiceLine, displayPrice, rateWithoutTax, savedLineTaxRate } from "../sales-invoice-calculations";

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

  it("reads a saved line's GST rate from its tax, not the product's rate today", () => {
    // Billed at 5%; the product has since moved to 12%.
    expect(savedLineTaxRate({ quantity: 2, price: 100, discountPct: 0, taxAmount: 10 }, 12)).toBe(5);
    // The product's rate still fits: it is kept.
    expect(savedLineTaxRate({ quantity: 2, price: 100, discountPct: 0, taxAmount: 24 }, 12)).toBe(12);
    // Small amounts round on the server; the slab is still found (3.33 x 5% = 0.17).
    expect(savedLineTaxRate({ quantity: 1, price: 3.33, discountPct: 0, taxAmount: 0.17 })).toBe(5);
    // Tax is on the discounted value: 200 - 10% = 180, 18% = 32.40.
    expect(savedLineTaxRate({ quantity: 2, price: 100, discountPct: 10, taxAmount: 32.4 })).toBe(18);
    // No saved tax: fall back to the given rate.
    expect(savedLineTaxRate({ quantity: 1, price: 10 }, 5)).toBe(5);
  });
});
