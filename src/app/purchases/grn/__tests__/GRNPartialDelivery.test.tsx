// Undelivered goods stay pending on the PO for the next GRN; they are never rejected.
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const api = vi.hoisted(() => ({
  purchaseOrdersApi: { getAll: vi.fn() },
  grnApi: { getAll: vi.fn(), getById: vi.fn(), getPOSummary: vi.fn(), getRemainingQuantities: vi.fn(), generateLotNumber: vi.fn(), receiveAgainstPO: vi.fn() },
  vendorsApi: { getAll: vi.fn() },
  inventoryApi: { getWarehouses: vi.fn() },
  settingsApi: { getCompanyProfile: vi.fn() },
}));
vi.mock("@/lib/api", () => ({ default: {}, ...api }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1", role: "SUPER_ADMIN" } }) }));
vi.mock("@/components/branch/BranchScope", () => ({ usePurchaseBranch: () => ({}) }));
vi.mock("@/components/modals/WarehouseFormSidebar", () => ({ default: () => null }));
vi.mock("@/components/documents/GSTInvoice", () => ({ default: () => null }));

import GRNPage from "../page";

const item = (id: string, name: string, quantity: number, price: number) => ({
  id, quantity, price, gstRate: 5, inventoryItem: { id: `m-${id}`, name, unit: "KG", shelfLifeDays: 30 },
});
const po = {
  id: "po1", poNumber: "PO-2026-015", status: "APPROVED", vendorId: "v1", vendor: { id: "v1", name: "Vendor 1" },
  warehouseId: "w1", createdAt: "2026-12-01T00:00:00Z", poItems: [item("a", "Iron", 25, 26), item("b", "Kambu Mix", 100, 35)],
};
const line = (poItemId: string, orderedQty: number) => ({ poItemId, orderedQty, deliveredQty: 0, receivedQty: 0, pendingQty: orderedQty });

beforeEach(() => {
  vi.clearAllMocks();
  api.purchaseOrdersApi.getAll.mockResolvedValue({ data: [po] });
  api.grnApi.getAll.mockResolvedValue({ data: [] });
  api.grnApi.getRemainingQuantities.mockResolvedValue({ data: [{ remaining: 25 }, { remaining: 100 }] });
  api.grnApi.getPOSummary.mockResolvedValue({ data: { poId: "po1", canReceive: true, lines: [line("a", 25), line("b", 100)], totals: { pendingQty: 125 }, grns: [] } });
  api.grnApi.generateLotNumber.mockResolvedValue({ data: { lotNumber: "LOT-20261222-00015" } });
  api.grnApi.receiveAgainstPO.mockResolvedValue({ data: { grn: { id: "g1", grnNumber: "GRN-1" }, summary: { poId: "po1", canReceive: true, lines: [], totals: {}, grns: [] } } });
  api.vendorsApi.getAll.mockResolvedValue({ data: [] });
  api.inventoryApi.getWarehouses.mockResolvedValue({ data: [{ id: "w1", name: "Central Warehouse" }] });
  api.settingsApi.getCompanyProfile.mockResolvedValue({ data: {} });
});

async function openPO() {
  render(<GRNPage />);
  fireEvent.click((await screen.findAllByText("PO-2026-015"))[0]);
  await screen.findByLabelText("Receive now quantity for Kambu Mix");
}

describe("GRN partial delivery", () => {
  it("a product that did not arrive is left off the GRN and listed as pending", async () => {
    await openPO();
    const qty = screen.getByLabelText("Receive now quantity for Kambu Mix");
    fireEvent.click(screen.getByRole("button", { name: "Mark not arrived: Kambu Mix" }));
    expect(qty).toHaveValue(0);
    expect(screen.getByLabelText("Rejected quantity for Kambu Mix")).toHaveValue(0);
    expect(screen.getByText("100 KG balance → next GRN")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Create & Post GRN/ }));
    const notice = (await screen.findByText(/stays pending for the next GRN/)).parentElement!;
    expect(within(notice).getByText("Kambu Mix")).toBeInTheDocument();
    expect(within(notice).queryByText("Iron")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Approve/ }));
    await waitFor(() => expect(api.grnApi.receiveAgainstPO).toHaveBeenCalledTimes(1));
    const sent = api.grnApi.receiveAgainstPO.mock.calls[0][1].items;
    expect(sent.map((i: any) => [i.poItemId, i.receivedQty, i.rejectedQty])).toEqual([["a", 25, 0]]);
  });

  it("part delivery shows the balance; Receive full restores it", async () => {
    await openPO();
    const qty = screen.getByLabelText("Receive now quantity for Kambu Mix");
    fireEvent.change(qty, { target: { value: "50" } });
    expect(screen.getByText("50 KG balance → next GRN")).toBeInTheDocument();
    expect(screen.getByText("Balance pending")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark not arrived: Kambu Mix" }));
    fireEvent.click(screen.getByRole("button", { name: "Receive full balance: Kambu Mix" }));
    expect(qty).toHaveValue(100);
    expect(screen.queryByText(/balance → next GRN/)).toBeNull();
  });

  it("rejected goods count as delivered: no balance is promised for the next GRN", async () => {
    await openPO();
    fireEvent.change(screen.getByLabelText("Rejected quantity for Kambu Mix"), { target: { value: "50" } });
    expect(screen.queryByText(/balance → next GRN/)).toBeNull();
    expect(screen.getByText(/Damaged goods only/)).toBeInTheDocument();
  });
});
