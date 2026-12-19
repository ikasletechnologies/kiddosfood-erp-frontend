import { describe, expect, it } from "vitest";
import { invoiceOutstanding, invoicePaymentParty } from "../invoice-payment";

describe("invoice payment popup values", () => {
  it("subtracts only payments that really count", () => {
    expect(invoiceOutstanding({
      finalAmount: 1000,
      payments: [
        { paidAmount: 250, status: "PAID" },
        { paidAmount: 100, status: "CANCELLED" },
        { paidAmount: 50, isCancelled: true, status: "PAID" },
        { paidAmount: 70, status: "PENDING" },
      ],
    })).toBe(750);
  });

  it("uses the invoice party type and id", () => {
    expect(invoicePaymentParty({ order: { partyType: "DEALER", partyId: "dealer-1", franchiseId: "seller" } }))
      .toEqual({ entityType: "DEALER", entityId: "dealer-1" });
    expect(invoicePaymentParty({ order: { partyType: "FRANCHISE", partyId: "branch-1", franchiseId: "seller" } }))
      .toEqual({ entityType: "FRANCHISE", entityId: "branch-1" });
  });

  it("never reads the selling branch as the buyer", () => {
    expect(invoicePaymentParty({ order: { customerId: "cust-1", franchiseId: "seller" } }))
      .toEqual({ entityType: "CUSTOMER", entityId: "cust-1" });
    expect(invoicePaymentParty({ order: { franchiseId: "seller" } }))
      .toEqual({ entityType: "CUSTOMER", entityId: undefined });
  });
});
