import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ bills: [] as any[], grn: null as any, vendors: [] as any[], materials: vi.fn(async (..._args: any[]) => ({ data: [{ id: "m9", name: "Mixer", sku: "FG-MIX", hsnCode: "2106", unit: "PC", price: 100, gstRate: 5 }] })), create: vi.fn(), preview: vi.fn(), files: vi.fn(async (..._args: any[]) => ({ data: [] as any[] })), upload: vi.fn(async (..._args: any[]) => ({ data: {} })), pay: vi.fn(async (..._args: any[]) => ({ data: {} })) }));
vi.mock("@/lib/api", () => ({
  vendorInvoicesApi: { getAll: async () => ({ data: mocks.bills }), create: mocks.create },
  vendorsApi: { getAll: async () => ({ data: mocks.vendors }), recordPayment: mocks.pay },
  accountsApi: { getAll: async () => ({ data: [{ id: "acc", name: "Cash", type: "CASH", balance: 5000 }] }) },
  grnApi: { getById: async () => ({ data: mocks.grn }) },
  purchaseOrdersApi: { getById: async () => ({ data: null }) },
  inventoryApi: { getWarehouses: async () => ({ data: [{ id: "w1", name: "Main" }] }) },
  rawMaterialsApi: { getAll: mocks.materials },
  productsApi: { getBulkNames: async () => ({ data: [] }) },
  attachmentsApi: { list: mocks.files, upload: mocks.upload },
  settingsApi: { getCompanyProfile: async () => ({ data: null }) },
}));
vi.mock("@/components/branch/BranchScope", () => ({ usePurchaseBranch: () => null }));
vi.mock("@/lib/api/user.api", () => ({ settingsApi: { getCompanyProfile: async () => ({ data: { state: "Tamil Nadu" } }) } }));
vi.mock("@/components/documents/GSTInvoice", () => ({ default: (props: any) => { mocks.preview(props); return null; } }));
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

it("a typed bill takes the Purchase Order fields and sends them to be saved", async () => {
  mocks.vendors = [{ id: "v2", name: "Beta", state: "Tamil Nadu" }];
  render(<Page />);
  fireEvent.click((await screen.findAllByRole("button", { name: /Add Purchase Bill/ }))[0]);
  fireEvent.focus(screen.getByRole("combobox", { name: "Vendor / Party" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Vendor / Party" }), { target: { value: "Beta" } });
  fireEvent.click(await screen.findByRole("option", { name: /Beta/ }));
  fireEvent.change(screen.getByLabelText("Purchase Type"), { target: { value: "FINISHED_GOODS" } });
  await waitFor(() => expect(mocks.materials).toHaveBeenLastCalledWith(false, undefined, undefined, "FINISHED_GOOD"));
  fireEvent.change(screen.getByLabelText("PO Date"), { target: { value: "2026-12-01" } });
  fireEvent.change(screen.getByLabelText("Expected Delivery"), { target: { value: "2026-12-30" } });
  fireEvent.change(screen.getByLabelText("Payment Terms"), { target: { value: "NET_30" } });
  await screen.findByRole("option", { name: "Main" });
  fireEvent.change(screen.getByLabelText("Delivery Warehouse"), { target: { value: "w1" } });

  fireEvent.focus(screen.getAllByLabelText("Item name")[0]);
  fireEvent.click(await screen.findByText("Mixer"));
  const hsn = screen.getAllByLabelText("HSN Code")[0];
  expect(hsn).toHaveValue("2106");
  fireEvent.change(hsn, { target: { value: "210" } });
  fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
  expect(mocks.create).not.toHaveBeenCalled(); // 3 digits is not an HSN code
  fireEvent.change(hsn, { target: { value: "21069099" } });
  fireEvent.click(screen.getByText("Add Description"));
  fireEvent.change(screen.getByPlaceholderText("Description..."), { target: { value: "Bought outside" } });
  fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
  await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
  expect(mocks.create.mock.calls[0][0]).toMatchObject({
    vendorId: "v2", purchaseType: "FINISHED_GOODS", poDate: "2026-12-01", expectedDeliveryDate: "2026-12-30", paymentTerms: "NET_30", warehouseId: "w1", internalNotes: "Bought outside",
    items: [{ name: "Mixer", inventoryItemId: "m9", hsnCode: "21069099", unit: "PCS", rate: 100, taxPct: 5 }],
  });
});

it("a bill from a GRN shows the order's details, locked, and does not send them", async () => {
  Object.assign(mocks.grn.procurementOrder, { createdAt: "2026-12-05T06:00:00.000Z", paymentTerms: "NET_15" });
  await openFromGrn();
  expect(screen.getByLabelText("PO Date")).toHaveValue("2026-12-05");
  expect(screen.getByLabelText("PO Date")).toBeDisabled();
  expect(screen.getByLabelText("Payment Terms")).toHaveValue("NET_15");
  fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
  await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
  expect(mocks.create.mock.calls[0][0]).not.toHaveProperty("poDate");
});

it("saves the state, the round-off and the attached file with the bill", async () => {
  mocks.vendors = [{ id: "v3", name: "Gamma", state: "Kerala" }];
  mocks.create.mockResolvedValue({ data: { id: "new-bill" } });
  const { container } = render(<Page />);
  fireEvent.click((await screen.findAllByRole("button", { name: /Add Purchase Bill/ }))[0]);
  await waitFor(() => expect(screen.getByLabelText("State of Supply")).toHaveValue("Tamil Nadu")); // ours
  fireEvent.focus(screen.getByRole("combobox", { name: "Vendor / Party" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Vendor / Party" }), { target: { value: "Gamma" } });
  fireEvent.click(await screen.findByRole("option", { name: /Gamma/ }));
  fireEvent.focus(screen.getAllByLabelText("Item name")[0]);
  fireEvent.click(await screen.findByText("Mixer"));
  fireEvent.change(screen.getByDisplayValue("100"), { target: { value: "99.6" } });
  await screen.findByText("IGST"); // Kerala to Tamil Nadu
  const picker = container.querySelectorAll('input[type="file"]')[1];
  fireEvent.change(picker, { target: { files: [new File(["%PDF-1.4"], "bill.pdf", { type: "application/pdf" })] } });
  await screen.findByText("bill.pdf");
  fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
  // 99.60 + 4.98 tax = 104.58, rounded up to 105
  await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
  expect(mocks.create.mock.calls[0][0]).toMatchObject({ stateOfSupply: "Tamil Nadu", amount: 105, roundOff: 0.42, taxAmount: 4.98 });
  await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(1));
  expect(mocks.upload.mock.calls[0][0]).toMatchObject({ entityType: "VENDOR_BILL", entityId: "new-bill", fileName: "bill.pdf" });
});

it("a saved bill prints its saved total and tax kind, and opens its files", async () => {
  mocks.bills = [{ ...bill, amount: 104, igst: 4.98, grnId: null, procurementOrder: { items: [{ name: "Mixer", hsnCode: "2106", qty: 1, rate: 99.5, taxPct: 5 }] } }];
  mocks.files.mockResolvedValueOnce({ data: [{ id: "f1", fileName: "scan.pdf", mimeType: "application/pdf", size: 9 }] });
  render(<Page />);
  fireEvent.click(await screen.findByTitle("View Purchase Bill"));
  const props = mocks.preview.mock.lastCall![0];
  expect(props.savedGrandTotal).toBe(104);
  expect(props.order).toMatchObject({ interState: true, items: [{ itemName: "Mixer", hsnCode: "2106", price: 99.5, gstRate: 5 }] });
  fireEvent.click(screen.getByTitle("Attachments"));
  expect(await screen.findByText("scan.pdf")).toBeInTheDocument();
  expect(mocks.files).toHaveBeenLastCalledWith("VENDOR_BILL", "b1");
});
