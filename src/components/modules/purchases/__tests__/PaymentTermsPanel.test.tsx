// Advance Payment (Partial): pay part now from an account, rest later.
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";

const api = vi.hoisted(() => ({
  purchaseOrdersApi: { getById: vi.fn(async () => ({ data: null })) },
  vendorsApi: { getAll: vi.fn(async () => ({ data: [] })), getById: vi.fn(async () => ({ data: null })) },
  accountsApi: {
    getAll: vi.fn(async () => ({ data: [
      { id: "bank1", name: "Main Bank", type: "BANK", balance: 50000, status: "ACTIVE" },
      { id: "cash1", name: "Petty Cash", type: "CASH", balance: 500, status: "ACTIVE" },
    ] })),
  },
}));
vi.mock("@/lib/api", () => ({ default: {}, ...api }));

import { PurchaseOrderProvider, usePurchaseOrder } from "@/context/PurchaseOrderContext";
import PaymentTermsPanel from "../PaymentTermsPanel";

let ctx: ReturnType<typeof usePurchaseOrder>;
function Probe() {
  ctx = usePurchaseOrder();
  return null;
}

async function setup(terms: string) {
  render(<PurchaseOrderProvider><Probe /><PaymentTermsPanel /></PurchaseOrderProvider>);
  // One ₹10,000 line, 0% GST.
  await act(async () => {
    ctx.updateItem("1", { materialId: "m1", name: "Rice", quantity: 100, price: 100, gstRate: 0 });
    ctx.setPaymentTerms(terms);
  });
}

describe("PaymentTermsPanel", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("partial advance: 30% now / 70% later, needs an account, offers modes for the account type", async () => {
    await setup("ADVANCE_PARTIAL");
    await waitFor(() => expect(screen.getByRole("option", { name: /Main Bank/ })).toBeInTheDocument());
    expect(ctx.totals.advanceNow).toBe(3000);
    expect(ctx.totals.balanceDue).toBe(7000);
    expect(ctx.errors).toContain("Select the account the advance is paid from.");

    fireEvent.change(screen.getByLabelText(/Paid from account/), { target: { value: "bank1" } });
    const modes = Array.from((screen.getByLabelText(/Payment mode/) as HTMLSelectElement).options).filter(o => o.value && !o.disabled).map(o => o.value);
    expect(modes).toEqual(["BANK_TRANSFER", "NEFT", "UPI"]);
    expect(ctx.advancePlan).toMatchObject({ accountId: "bank1", paymentMode: "BANK_TRANSFER", accountBalance: 50000 });
    expect(ctx.errors.filter(e => /advance|account/i.test(e))).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "50%" }));
    expect(ctx.totals.advanceNow).toBe(5000);

    fireEvent.click(screen.getByRole("button", { name: "₹" }));
    fireEvent.change(screen.getByLabelText(/Advance to pay now/), { target: { value: "2500" } });
    expect(ctx.totals.advanceNow).toBe(2500);
    expect(ctx.totals.balanceDue).toBe(7500);
  });

  it("flags insufficient balance in the chosen account", async () => {
    await setup("ADVANCE_PARTIAL");
    await waitFor(() => expect(screen.getByRole("option", { name: /Petty Cash/ })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/Paid from account/), { target: { value: "cash1" } });
    expect(ctx.errors.some(e => /Insufficient balance/.test(e))).toBe(true);
  });

  it("payment mode first: lists all methods and narrows / auto-picks the account", async () => {
    await setup("ADVANCE_PARTIAL");
    await waitFor(() => expect(screen.getByRole("option", { name: /Main Bank/ })).toBeInTheDocument());
    const modeSelect = screen.getByLabelText(/Payment mode/) as HTMLSelectElement;
    expect(modeSelect.disabled).toBe(false);
    expect(Array.from(modeSelect.options).map(o => o.value)).toEqual(["", "CASH", "BANK_TRANSFER", "NEFT", "UPI"]);

    fireEvent.change(modeSelect, { target: { value: "NEFT" } });
    expect(ctx.advancePlan).toMatchObject({ paymentMode: "NEFT", accountId: "bank1" });
    expect((screen.getByRole("option", { name: /Petty Cash/ }) as HTMLOptionElement).disabled).toBe(true);

    fireEvent.change(modeSelect, { target: { value: "CASH" } });
    expect(ctx.advancePlan).toMatchObject({ paymentMode: "CASH", accountId: "cash1" });
  });

  it("shows why accounts are missing and can retry", async () => {
    api.accountsApi.getAll.mockRejectedValueOnce({ response: { status: 403 } });
    await setup("ADVANCE_100");
    await waitFor(() => expect(screen.getByText(/don't have access to company accounts/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    await waitFor(() => expect(screen.getByRole("option", { name: /Main Bank/ })).toBeInTheDocument());
    expect(api.accountsApi.getAll).toHaveBeenCalledTimes(2);
  });

  it("net terms: nothing now, full amount later with a due date; no account needed", async () => {
    await setup("NET_30");
    expect(ctx.totals.advanceNow).toBe(0);
    expect(ctx.totals.balanceDue).toBe(10000);
    expect(screen.queryByLabelText(/Paid from account/)).toBeNull();
    expect(screen.getByText(/Due by/)).toBeInTheDocument();
    expect(api.accountsApi.getAll).not.toHaveBeenCalled();
  });
});
