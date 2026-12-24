import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const getHqReceipts = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/franchise.api", () => ({ franchiseApi: { getHqReceipts } }));
import HqReceipts from "../HqReceipts";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const base = {
  invoiceNum: "INV-9", orderedAt: "2026-12-20T00:00:00Z", dispatchedAt: "2026-12-21T00:00:00Z", receivedAt: "2026-12-22T10:00:00Z", receivedBy: "Raj",
  from: "Headquarters", branch: { name: "Raj Branch" }, subTotal: 243.8, taxAmount: 12.19, deliveryCharges: 0, totalAmount: 256,
  items: [{ name: "Finger Millet", sku: "FG-1", unit: null, quantity: 10, rate: 24.38, amount: 243.8 }],
};

it("gives a GRN and a PO copy for an HQ order, and only a GRN for a direct challan", async () => {
  getHqReceipts.mockResolvedValue({ data: { total: 2, items: [
    { ...base, id: "1", receiptNumber: "GRN-FO-1", purchaseOrderNumber: "FO-1", challanNumber: null },
    { ...base, id: "2", receiptNumber: "GRN-DC-2", purchaseOrderNumber: null, challanNumber: "DC-2" },
  ] } });
  render(<HqReceipts branchId="b1" />);
  fireEvent.click(await screen.findByRole("button", { name: "GRN GRN-FO-1" }));
  const grn = within(screen.getByRole("dialog"));
  expect(grn.getByText("Goods Receipt Note")).toBeInTheDocument();
  expect(grn.getByText("₹256.00")).toBeInTheDocument();
  expect(grn.getByText("₹0.01")).toBeInTheDocument();
  fireEvent.click(grn.getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "PO FO-1" }));
  expect(within(screen.getByRole("dialog")).getByText("Purchase Order")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /^PO / })).toHaveLength(1);
  expect(getHqReceipts).toHaveBeenCalledWith(expect.objectContaining({ franchiseId: "b1", page: 1 }));
});
