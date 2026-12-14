import { describe, expect, it } from "vitest";
import { grnBills, grnLineResult, grnReviewStatus, grnStatusCounts } from "../grn-status";

const line = (received: number, accepted: number) => ({ receivedQty: received, acceptedQty: accepted, rejectedQty: received - accepted });

describe("GRN review status", () => {
  it("posted with nothing rejected -> Approved", () => {
    expect(grnReviewStatus({ status: "COMPLETED", items: [line(40, 40), line(20, 20)] })).toBe("APPROVED");
  });
  it("posted with some rejected -> Partially approved", () => {
    expect(grnReviewStatus({ status: "COMPLETED", items: [line(40, 35), line(20, 20)] })).toBe("PARTIAL");
  });
  it("fully rejected -> Rejected; draft -> Pending; cancelled", () => {
    expect(grnReviewStatus({ status: "REJECTED", items: [line(10, 0)] })).toBe("REJECTED");
    expect(grnReviewStatus({ status: "PENDING", items: [line(10, 10)] })).toBe("PENDING");
    expect(grnReviewStatus({ status: "CANCELLED", items: [] })).toBe("CANCELLED");
  });
  it("line results", () => {
    expect(grnLineResult(line(40, 35))).toBe("PARTIAL");
    expect(grnLineResult(line(5, 0))).toBe("REJECTED");
    expect(grnLineResult(line(5, 5))).toBe("APPROVED");
  });
  it("KPI counts and purchase bills", () => {
    const grns = [
      { status: "COMPLETED", items: [line(40, 40)], invoices: [{ id: "b1", amount: 1000, status: "PAID" }] },
      { status: "COMPLETED", items: [line(40, 35)], invoices: [{ id: "b2", amount: 500.5, status: "PENDING" }] },
      { status: "REJECTED", items: [line(10, 0)], invoices: [] },
      { status: "PENDING", items: [line(10, 10)] },
    ];
    expect(grnStatusCounts(grns)).toEqual({ ALL: 4, APPROVED: 1, PARTIAL: 1, REJECTED: 1, PENDING: 1, CANCELLED: 0 });
    expect(grnBills(grns)).toEqual({ count: 2, amount: 1500.5, unpaid: 1 });
  });
});
