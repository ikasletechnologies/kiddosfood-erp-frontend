import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ bills: [] as any[], grn: null as any, create: vi.fn(), pay: vi.fn(async (..._args: any[]) => ({ data: {} })) }));
vi.mock("@/lib/api", () => ({
  vendorInvoicesApi: { getAll: async () => ({ data: mocks.bills }), create: mocks.create },
  vendorsApi: { getAll: async () => ({ data: [] }), recordPayment: mocks.pay },
  accountsApi: { getAll: async () => ({ data: [{ id: "acc", name: "Cash", type: "CASH", balance: 5000 }] }) },
  grnApi: { getById: async () => ({ data: mocks.grn }) },
  purchaseOrdersApi: { getById: async () => ({ data: null }) },
  settingsApi: { getCompanyProfile: async () => ({ data: null }) },
}));
vi.mock("@/components/documents/GSTInvoice", () => ({ default: () => null }));
vi.mock("@/components/modals/AccountFormModal", () => ({ default: () => null }));
import Page from "../page";

const bill = { id: "b1", grnId: "g1", vendorId: "v1", vendor: { name: "Alpha" }, invoiceNumber: "BILL-PO-1-000001", billDate: "2026-12-10T06:30:00.000Z", amount: 1050, outstanding: 1050, discountAmount: 0, freightCost: 0, status: "PENDING" };
beforeEach(() => {
  mocks.bills = [bill];
  mocks.grn = {
    id: "g1", poId: "po1", freightCost: 40, vendorId: "v1",
    procurementOrder: { vendorId: "v1", poNumber: "PO-1", vendor: { id: "v1", name: "Alpha" }, subtotal: 1000, poItems: [{ inventoryItemId: "m1", gstRate: 5, price: 10 }] },
    items: [{ materialId: "m1", acceptedQty: 100, price: 10, unit: "PC", inventoryItem: { id: "m1", name: "Sugar", unit: "PC" } }],
  };
  mocks.create.mockReset().mockResolvedValue({ data: {} });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.pushState({}, "", "/"); });
const openFromGrn = async () => {
  window.history.pushState({}, "", "/purchases/invoices?grnId=g1");
  render(<Page />);
  const number = await screen.findByLabelText("Vendor's Bill No.");
  await waitFor(() => expect(number).toHaveValue("BILL-PO-1-000001"));
  return number;
};

it("PUR-05: shows the GRN's bill number and date, and saves the vendor's own number", async () => {
  fireEvent.change(await openFromGrn(), { target: { value: " VENDOR-77 " } });
  fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
  await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
  expect(mocks.create.mock.calls[0][0]).toMatchObject({ grnId: "g1", invoiceNumber: "VENDOR-77", billDate: "2026-12-10", freightCost: 0, amount: 1050 });
  expect(mocks.create.mock.calls[0][0].confirmDuplicate).toBeUndefined();
});

it("PUR-01: asks before saving what may be the same purchase twice", async () => {
  await openFromGrn();
  mocks.create.mockRejectedValueOnce({ response: { data: { code: "POSSIBLE_DUPLICATE_BILL", error: "This vendor already has bill X." } } });
  const ask = vi.spyOn(window, "confirm").mockReturnValueOnce(false);
  const save = screen.getByRole("button", { name: /^Save/ });
  fireEvent.click(save);
  await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
  expect(mocks.create).toHaveBeenCalledTimes(1);
  mocks.create.mockRejectedValueOnce({ response: { data: { code: "POSSIBLE_DUPLICATE_BILL", error: "This vendor already has bill X." } } });
  ask.mockReturnValueOnce(true);
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(3));
  expect(mocks.create.mock.calls[2][0].confirmDuplicate).toBe(true);
});

it("PUR-28: a hand-typed bill says it adds no stock; a payment carries a one-time key", async () => {
  render(<Page />);
  fireEvent.click(await screen.findByRole("button", { name: /Make Payment/ }));
  const buttons = await screen.findAllByRole("button", { name: /Pay/ });
  fireEvent.click(buttons[buttons.length - 1]);
  await waitFor(() => expect(mocks.pay).toHaveBeenCalledTimes(1));
  expect(mocks.pay.mock.calls[0][1]).toMatchObject({ vendorInvoiceId: "b1", amount: 1050 });
  expect(mocks.pay.mock.calls[0][1].idempotencyKey).toMatch(/^bill-b1-/);
  cleanup();
  render(<Page />);
  fireEvent.click((await screen.findAllByRole("button", { name: /Add Purchase Bill/ }))[0]);
  expect(screen.getByRole("note")).toHaveTextContent("This bill adds no stock.");
});
