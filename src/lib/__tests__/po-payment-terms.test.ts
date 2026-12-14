import { describe, expect, it } from "vitest";
import { accountTypesForMode, isModeAllowedForAccount, advancePlanErrors, computePaymentPlan, DEFAULT_ADVANCE_PLAN, netDueDate, paymentModesFor, paymentTermsLabel } from "../po-payment-terms";

const plan = (patch: Partial<typeof DEFAULT_ADVANCE_PLAN> = {}) => ({ ...DEFAULT_ADVANCE_PLAN, ...patch });

describe("computePaymentPlan", () => {
  it("partial advance by percent: 30% now, 70% later", () => {
    const p = computePaymentPlan({ total: 10000, creditApplied: 0, terms: "ADVANCE_PARTIAL", plan: plan({ percent: 30 }) });
    expect(p).toMatchObject({ payable: 10000, payNow: 3000, payLater: 7000, payNowPercent: 30 });
  });
  it("partial advance by amount, after vendor credit", () => {
    const p = computePaymentPlan({ total: 10000, creditApplied: 1000, terms: "ADVANCE_PARTIAL", plan: plan({ inputMode: "AMOUNT", amount: 4000 }) });
    expect(p).toMatchObject({ payable: 9000, payNow: 4000, payLater: 5000 });
  });
  it("100% advance pays the whole payable amount", () => {
    expect(computePaymentPlan({ total: 2500.5, creditApplied: 500, terms: "ADVANCE_100", plan: plan() })).toMatchObject({ payNow: 2000.5, payLater: 0 });
  });
  it("immediate / net terms pay nothing now", () => {
    expect(computePaymentPlan({ total: 800, creditApplied: 0, terms: "NET_30", plan: plan({ percent: 50 }) })).toMatchObject({ payNow: 0, payLater: 800 });
    expect(computePaymentPlan({ total: 800, creditApplied: 0, terms: "IMMEDIATE", plan: plan() })).toMatchObject({ payNow: 0, payLater: 800 });
  });
  it("caps pay-now at the payable amount", () => {
    expect(computePaymentPlan({ total: 100, creditApplied: 0, terms: "ADVANCE_PARTIAL", plan: plan({ inputMode: "AMOUNT", amount: 500 }) })).toMatchObject({ payNow: 100, payNowRequested: 500, payLater: 0 });
  });
});

describe("advancePlanErrors", () => {
  const errs = (terms: string, p: ReturnType<typeof plan>, total = 1000) =>
    advancePlanErrors({ terms, plan: p, payment: computePaymentPlan({ total, creditApplied: 0, terms, plan: p }) });

  it("requires an amount, an account and a mode for a partial advance", () => {
    expect(errs("ADVANCE_PARTIAL", plan({ percent: 0 }))).toContain("Enter the advance amount to pay now.");
    expect(errs("ADVANCE_PARTIAL", plan({ percent: 30 }))).toContain("Select the account the advance is paid from.");
    expect(errs("ADVANCE_PARTIAL", plan({ percent: 30, accountId: "a1", paymentMode: "CASH", accountBalance: 5000 }))).toEqual([]);
  });
  it("rejects a partial advance equal to the full amount", () => {
    expect(errs("ADVANCE_PARTIAL", plan({ percent: 100, accountId: "a1", paymentMode: "CASH" }))[0]).toMatch(/less than the amount payable/);
  });
  it("flags insufficient account balance", () => {
    expect(errs("ADVANCE_100", plan({ accountId: "a1", paymentMode: "CASH", accountBalance: 200 }))[0]).toMatch(/Insufficient balance/);
  });
  it("no advance checks for other terms", () => {
    expect(errs("NET_30", plan())).toEqual([]);
  });
});

describe("helpers", () => {
  it("net due date is n days after the base date", () => {
    expect(netDueDate("2026-11-26", "NET_30")).toBe("2026-12-26");
    expect(netDueDate("2026-11-26", "IMMEDIATE")).toBeNull();
  });
  it("payment modes follow the account type", () => {
    expect(paymentModesFor("CASH").map(m => m.value)).toEqual(["CASH"]);
    expect(paymentModesFor("BANK").map(m => m.value)).toContain("NEFT");
    expect(accountTypesForMode("UPI").sort()).toEqual(["BANK", "UPI"]);
    expect(accountTypesForMode("NEFT")).toEqual(["BANK"]);
    expect(accountTypesForMode("CASH")).toEqual(["CASH"]);
    expect(isModeAllowedForAccount("CASH", "BANK")).toBe(false);
    expect(isModeAllowedForAccount("upi", "BANK")).toBe(true);
  });
  it("labels", () => {
    expect(paymentTermsLabel("ADVANCE_PARTIAL")).toBe("Advance Payment (Partial)");
    expect(paymentTermsLabel(null)).toBe("Immediate");
  });
});
