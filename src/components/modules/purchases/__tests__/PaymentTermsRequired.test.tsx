// Payment terms are required on the PO form, and each choice reaches the API.
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  create: vi.fn(async (_p: any) => ({ data: { poNumber: "PO-1" } })),
  update: vi.fn(async (_id: string, _p: any) => ({ data: {} })),
  getById: vi.fn(async (): Promise<any> => ({ data: null })),
}));
vi.mock("@/components/branch/BranchScope", () => ({ usePurchaseBranch: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("react-hot-toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api", () => ({
  default: {},
  inventoryApi: { getWarehouses: vi.fn(async () => ({ data: [] })) },
  purchaseOrdersApi: { create: h.create, update: h.update, getById: h.getById },
  vendorsApi: { getAll: vi.fn(async () => ({ data: [] })) },
  accountsApi: { getAll: vi.fn(async () => ({ data: [{ id: "bank1", name: "Main Bank", type: "BANK", balance: 50000, status: "ACTIVE" }] })) },
}));
vi.mock("@/components/documents/BillingSection", () => ({ default: () => null }));
vi.mock("@/components/documents/LineItemsTable", () => ({ default: () => null }));
vi.mock("@/components/documents/DocumentSummary", () => ({ default: () => null }));
vi.mock("@/components/modals/WarehouseFormSidebar", () => ({ default: () => null }));

import { PurchaseOrderProvider, usePurchaseOrder } from "@/context/PurchaseOrderContext";
import { purchaseBusinessDate } from "@/lib/purchase-dates";
import { PAYMENT_TERMS_OPTIONS } from "@/lib/po-payment-terms";
import { NewPurchaseContent } from "../PurchaseFormContent";

let ctx: ReturnType<typeof usePurchaseOrder>;
function Probe() { ctx = usePurchaseOrder(); return null; }

// A complete ₹10,000 order except for the payment terms.
async function openNew() {
  await act(async () => { render(<PurchaseOrderProvider><Probe /><NewPurchaseContent /></PurchaseOrderProvider>); });
  await act(async () => { ctx.setSelectedVendor({ id: "v1", name: "Vendor One", status: "ACTIVE", advanceBalance: 0, balanceDue: 0 }); });
  await act(async () => {
    ctx.setExpectedDeliveryDate(purchaseBusinessDate());
    ctx.updateItem(ctx.items[0].id, { materialId: "m1", name: "Rice", quantity: 100, price: 100, gstRate: 0 });
  });
}
const terms = () => screen.getByLabelText(/Payment terms/) as HTMLSelectElement;

describe("PO payment terms are required", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("blocks Create PO until terms are selected", async () => {
    await openNew();
    expect(terms()).toBeRequired();
    expect(ctx.errors).toEqual(["Select the payment terms."]);
    expect(screen.getByRole("button", { name: "Create PO" })).toBeDisabled();
    fireEvent.change(terms(), { target: { value: "IMMEDIATE" } });
    expect(screen.getByRole("button", { name: "Create PO" })).toBeEnabled();
  });

  it.each(PAYMENT_TERMS_OPTIONS.map(o => o.value))("%s is saved with the right advance", async value => {
    await openNew();
    fireEvent.change(terms(), { target: { value } });
    const advance = value === "ADVANCE_100" ? 10000 : value === "ADVANCE_PARTIAL" ? 3000 : 0;
    if (advance) {
      expect(screen.getByRole("button", { name: "Create PO" })).toBeDisabled();
      await waitFor(() => expect(screen.getByRole("option", { name: /Main Bank/ })).toBeInTheDocument());
      fireEvent.change(screen.getByLabelText(/Payment mode/), { target: { value: "ONLINE" } });
      fireEvent.change(screen.getByLabelText(/Reference/), { target: { value: "UTR1" } });
    }
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Create PO" })); });
    const sent = h.create.mock.calls[0][0];
    expect(sent.paymentTerms).toBe(value);
    expect(sent.advancePayment).toEqual(advance ? { amount: advance, accountId: "bank1", paymentMode: "ONLINE", reference: "UTR1" } : undefined);
  });

  it("editing shows what was already paid, not a new payment", async () => {
    h.getById.mockResolvedValue({ data: {
      id: "po1", poNumber: "PO-1", status: "DRAFT", paymentTerms: "ADVANCE_100", paid: 2500, createdAt: new Date().toISOString(),
      vendor: { id: "v1", name: "Vendor One", status: "ACTIVE" },
      poItems: [{ id: "l1", inventoryItemId: "m1", quantity: 100, price: 100, gstRate: 0, inventoryItem: { name: "Rice", unit: "KG" } }],
    } });
    await act(async () => { render(<PurchaseOrderProvider editId="po1"><Probe /><NewPurchaseContent editId="po1" /></PurchaseOrderProvider>); });
    await waitFor(() => expect(ctx.totals.total).toBe(10000));
    expect(ctx.totals.advanceNow).toBe(0);
    expect(ctx.totals.balanceDue).toBe(7500);
    expect(screen.getByText("Already paid")).toBeInTheDocument();
    expect(screen.queryByText(/Pay now \(advance\)/)).toBeNull();
  });
});
