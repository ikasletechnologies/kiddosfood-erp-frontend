import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EWayBillDetail from "../EWayBillDetail";
import { Masters } from "../ewaybill-ui";

const api = vi.hoisted(() => ({ validate: vi.fn(), submit: vi.fn(), reconcile: vi.fn(), getById: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ ewayBillApi: api }));
vi.mock("@/context/ToastContext", () => ({ useToast: () => ({ showToast: toast }) }));

const masters: Masters = { subSupplyTypes: { "1": "Supply" }, supplyDocMatrix: {}, docTypes: { INV: "Tax Invoice" }, transModes: { "1": "Road" }, cancelReasons: {}, vehicleUpdateReasons: {}, extensionReasons: {}, threshold: 50000, consignor: {}, generationAvailable: true };
const row = { id: "d1", refNumber: "EWB-DFT-00001", status: "DRAFT", sourceType: "SALE_INVOICE", docType: "INV", docNo: "INV-1", docDate: "2026-12-14", transactionType: 1, totInvValue: 105, toTradeName: "Buyer", fromStateCode: 33, toStateCode: 33, actFromStateCode: 33, actToStateCode: 33, transDistance: 10, items: [] };
const mount = (extra: any = {}, m: any = {}) => {
  const onChanged = vi.fn();
  render(<EWayBillDetail masters={{ ...masters, ...m }} row={{ ...row, ...extra }} onBack={vi.fn()} onEdit={vi.fn()} onChanged={onChanged} />);
  return onChanged;
};

describe("E-Way Bill generation from the detail screen", () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(cleanup);

  it("generates a sale invoice draft after confirmation", async () => {
    api.validate.mockResolvedValue({ data: { valid: true, errors: [] } });
    api.submit.mockResolvedValue({ data: { ...row, status: "GENERATED" } });
    const onChanged = mount();
    fireEvent.click(screen.getByRole("button", { name: "Generate E-Way Bill" }));
    expect(api.submit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ status: "GENERATED" })));
  });

  it("shows validation errors and does not submit", async () => {
    api.validate.mockResolvedValue({ data: { valid: false, errors: ["Vehicle number is required"] } });
    api.getById.mockResolvedValue({ data: row });
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Generate E-Way Bill" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Vehicle number is required", "error"));
    expect(api.submit).not.toHaveBeenCalled();
  });

  it("offers only a status check while the result is unknown", async () => {
    api.reconcile.mockResolvedValue({ data: { ...row, status: "GENERATED" } });
    const onChanged = mount({ status: "PROCESSING", provider: "PERIONE_PRODUCTION" });
    expect(screen.queryByRole("button", { name: /Generate|Try Again|Delete/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Check Status" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("shows why a draft failed and lets it be retried", () => {
    mount({ status: "FAILED", generationError: "Invalid Consignee GSTIN (code 212)" });
    expect(screen.getByText(/Invalid Consignee GSTIN/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try Again" })).toBeInTheDocument();
  });

  it("marks sandbox bills as tests, and hides generation without an API setup", () => {
    mount({ status: "GENERATED", provider: "PERIONE_SANDBOX", ewbNumber: "123456789012" });
    expect(screen.getByText(/not valid for moving goods/)).toBeInTheDocument();
    cleanup();
    mount({}, { generationAvailable: false });
    expect(screen.queryByRole("button", { name: "Generate E-Way Bill" })).toBeNull();
  });
});
