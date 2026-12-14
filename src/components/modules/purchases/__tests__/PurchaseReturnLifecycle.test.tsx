// GRN-rejection PO Return lifecycle actions and the PO receiving history panel.
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({ grnApi: { getPOSummary: vi.fn() } }));
vi.mock("@/lib/api", () => ({ default: {}, ...api }));

import PurchaseReturnDetailsModal from "../PurchaseReturnDetailsModal";
import POReceivingHistory from "../POReceivingHistory";

const base = {
  id: "r1", returnNumber: "PR-0001", returnSource: "GRN_REJECTION", reason: "Wet sugar", createdAt: "2026-11-26T10:00:00Z",
  vendor: { name: "Grocer" }, procurementOrderId: "po1", procurementOrder: { poNumber: "PO-1001" },
  goodsReceipt: { id: "g1", grnNumber: "GRN-2026-00001" },
  items: [{ id: "i1", itemName: "Sugar", quantity: 5, unit: "KG", rate: 40, totalAmount: 200, reason: "Wet sugar", replacementReceivedQty: 0 }],
};

function renderModal(data: any) {
  const onUpdateStatus = vi.fn();
  render(<PurchaseReturnDetailsModal data={data} onClose={() => {}} onUpdateStatus={onUpdateStatus} />);
  return onUpdateStatus;
}

describe("PO Return lifecycle (GRN rejection)", () => {
  it("pending: approve needs a reason; no cancel and no direct completion", () => {
    const cb = renderModal({ ...base, status: "PENDING", reason: "PENDING_RETURN_REASON" });
    const approve = screen.getByRole("button", { name: /Approve Return/ });
    expect(approve).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Cancel Return/ })).toBeNull();
    fireEvent.change(screen.getByLabelText(/Return Reason/), { target: { value: "Torn bags" } });
    fireEvent.click(approve);
    expect(cb).toHaveBeenCalledWith("r1", "APPROVED", { reason: "Torn bags" });
    expect(screen.getByRole("link", { name: "GRN-2026-00001" })).toHaveAttribute("href", "/purchases/grn?grnId=g1");
  });

  it("approved: marks dispatched with date and reference", () => {
    const cb = renderModal({ ...base, status: "APPROVED" });
    fireEvent.change(screen.getByLabelText(/Return reference/), { target: { value: "LR-55" } });
    fireEvent.click(screen.getByRole("button", { name: /Mark Returned to Vendor/ }));
    expect(cb.mock.calls[0][1]).toBe("RETURNED_TO_VENDOR");
    expect(cb.mock.calls[0][2]).toMatchObject({ dispatchReference: "LR-55" });
    expect(cb.mock.calls[0][2].dispatchedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("returned: acknowledge or choose credit / replacement (one action at a time)", async () => {
    const cb = renderModal({ ...base, status: "RETURNED_TO_VENDOR" });
    for (const name of [/Vendor Acknowledged/, /Vendor Will Replace/, /Vendor Will Credit/]) {
      const btn = screen.getByRole("button", { name });
      await waitFor(() => expect(btn).not.toBeDisabled());
      fireEvent.click(btn);
    }
    await waitFor(() => expect(cb).toHaveBeenCalledTimes(3));
    expect(cb.mock.calls.map(c => c[1])).toEqual(["VENDOR_ACKNOWLEDGED", "REPLACEMENT_PENDING", "CREDIT_PENDING"]);
  });

  it("blocks a double click while an update is in flight", async () => {
    let release!: () => void;
    const onUpdateStatus = vi.fn(() => new Promise<void>(r => { release = r; }));
    render(<PurchaseReturnDetailsModal data={{ ...base, status: "APPROVED" }} onClose={() => {}} onUpdateStatus={onUpdateStatus} />);
    const btn = screen.getByRole("button", { name: /Mark Returned to Vendor/ });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(onUpdateStatus).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(btn).not.toBeDisabled());
  });

  it("credit pending: completes with the credit note reference", () => {
    const cb = renderModal({ ...base, status: "CREDIT_PENDING", resolution: "CREDIT" });
    fireEvent.change(screen.getByLabelText(/credit note reference/i), { target: { value: "CN-9" } });
    fireEvent.click(screen.getByRole("button", { name: /Credit Received/ }));
    expect(cb).toHaveBeenCalledWith("r1", "COMPLETED", { creditNoteRef: "CN-9" });
  });

  it("replacement pending: waits for the replacement GRN, can still switch to credit", () => {
    const cb = renderModal({ ...base, status: "REPLACEMENT_PENDING", resolution: "REPLACEMENT" });
    expect(screen.getByText(/completes automatically/)).toBeInTheDocument();
    expect(screen.getByText("0 / 5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Complete/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Switch to Credit/ }));
    expect(cb).toHaveBeenCalledWith("r1", "CREDIT_PENDING", undefined);
  });

  it("partly replaced: no switch back to credit", () => {
    renderModal({ ...base, status: "REPLACEMENT_PENDING", resolution: "REPLACEMENT", items: [{ ...base.items[0], replacementReceivedQty: 2 }] });
    expect(screen.queryByRole("button", { name: /Switch to Credit/ })).toBeNull();
  });

  it("manual returns keep confirm / cancel", async () => {
    const cb = renderModal({ ...base, returnSource: "MANUAL", status: "PENDING", goodsReceipt: null });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Return/ }));
    const cancel = screen.getByRole("button", { name: /Cancel Return/ });
    await waitFor(() => expect(cancel).not.toBeDisabled());
    fireEvent.click(cancel);
    await waitFor(() => expect(cb).toHaveBeenCalledTimes(2));
    expect(cb.mock.calls.map(c => c[1])).toEqual(["COMPLETED", "CANCELLED"]);
  });
});

describe("POReceivingHistory", () => {
  beforeEach(() => { api.grnApi.getPOSummary.mockReset(); });

  it("shows line reconciliation, every GRN and every return with links", async () => {
    api.grnApi.getPOSummary.mockResolvedValue({ data: {
      receiptStatus: "FULLY_RECEIVED",
      totals: { returnPendingQty: 7 },
      lines: [{ poItemId: "l1", itemName: "Sugar", unit: "KG", orderedQty: 100, deliveredQty: 100, acceptedQty: 93, rejectedQty: 7, pendingQty: 0, returnPendingQty: 7, returnCompletedQty: 0, replacementDueQty: 0, replacementPendingQty: 0 }],
      grns: [
        { id: "g2", grnNumber: "GRN-2026-00002", receivedAt: "2026-11-27", displayStatus: "POSTED", createdByName: "Admin", purchaseReturn: { id: "r2", returnNumber: "PR-0002", status: "PENDING" },
          items: [{ id: "gi2", poItemId: "l1", receivedQty: 60, acceptedQty: 58, rejectedQty: 2, rejectionReason: "Torn bag", warehouse: { name: "Main" }, inventoryBatch: { lotNumber: "LOT-2" } }] },
        { id: "g1", grnNumber: "GRN-2026-00001", receivedAt: "2026-11-26", displayStatus: "POSTED", createdByName: "Admin", purchaseReturn: { id: "r1", returnNumber: "PR-0001", status: "RETURNED_TO_VENDOR" },
          items: [{ id: "gi1", poItemId: "l1", receivedQty: 40, acceptedQty: 35, rejectedQty: 5, rejectionReason: "Wet", warehouse: { name: "Main" }, inventoryBatch: { lotNumber: "LOT-1" } }] },
      ],
      returns: [
        { id: "r2", returnNumber: "PR-0002", returnSource: "GRN_REJECTION", status: "PENDING", goodsReceipt: { id: "g2", grnNumber: "GRN-2026-00002" }, items: [{ id: "ri2", itemName: "Sugar", quantity: 2, unit: "KG", reason: "Torn bag" }] },
        { id: "r1", returnNumber: "PR-0001", returnSource: "GRN_REJECTION", status: "RETURNED_TO_VENDOR", dispatchedAt: "2026-11-27", dispatchReference: "LR-1", goodsReceipt: { id: "g1", grnNumber: "GRN-2026-00001" }, items: [{ id: "ri1", itemName: "Sugar", quantity: 5, unit: "KG", reason: "Wet" }] },
      ],
    } });
    render(<POReceivingHistory poId="po1" />);
    await waitFor(() => expect(screen.getByText(/Delivery reconciliation/)).toBeInTheDocument());
    expect(api.grnApi.getPOSummary).toHaveBeenCalledWith("po1");
    expect(screen.getByText("93")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "GRN-2026-00001" })[0]).toHaveAttribute("href", "/purchases/grn?grnId=g1");
    expect(screen.getAllByRole("link", { name: "PR-0002" })[0]).toHaveAttribute("href", "/purchases/returns?returnId=r2");
    expect(screen.getByText("LOT-1")).toBeInTheDocument();
    expect(screen.getByText(/LR-1/)).toBeInTheDocument();
    expect(screen.getByText("GRN history (2)")).toBeInTheDocument();
    expect(screen.getByText("PO Return history (2)")).toBeInTheDocument();
  });

  it("shows an error when the summary cannot be loaded", async () => {
    api.grnApi.getPOSummary.mockRejectedValue({ response: { data: { error: "Purchase Order not found" } } });
    render(<POReceivingHistory poId="nope" />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Purchase Order not found"));
  });
});
