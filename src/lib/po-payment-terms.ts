// Purchase Order payment terms (mirrors backend po-payment-terms.ts).
//   IMMEDIATE        full amount when the goods / bill are received
//   ADVANCE_100      100% paid now, at PO creation
//   ADVANCE_PARTIAL  part paid now (advance), balance paid later
//   NET_<n>          full amount due n days after delivery

export const PAYMENT_TERMS_OPTIONS = [
  { value: "IMMEDIATE", label: "Immediate" },
  { value: "ADVANCE_100", label: "Advance Payment (100%)" },
  { value: "ADVANCE_PARTIAL", label: "Advance Payment (Partial)" },
  { value: "NET_7", label: "Net 7 Days" },
  { value: "NET_15", label: "Net 15 Days" },
  { value: "NET_30", label: "Net 30 Days" },
  { value: "NET_45", label: "Net 45 Days" },
  { value: "NET_60", label: "Net 60 Days" },
] as const;

/** Shown when a Purchase Order is saved without payment terms (required). */
export const PAYMENT_TERMS_REQUIRED = "Select the payment terms.";

export function paymentTermsLabel(value?: string | null): string {
  if (!value) return "Immediate";
  return PAYMENT_TERMS_OPTIONS.find(o => o.value === value)?.label || value;
}

export const isAdvanceTerms = (terms?: string | null) => terms === "ADVANCE_100" || terms === "ADVANCE_PARTIAL";

export function netTermDays(terms?: string | null): number | null {
  const m = /^NET_(\d+)$/.exec(String(terms || ""));
  return m ? Number(m[1]) : null;
}

/** Due date (YYYY-MM-DD) for NET_<n> terms: n days after `baseDate`. */
export function netDueDate(baseDate: string, terms?: string | null): string | null {
  const days = netTermDays(terms);
  if (days === null || !/^\d{4}-\d{2}-\d{2}$/.test(baseDate || "")) return null;
  const [y, m, d] = baseDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Payment modes the backend can record, per account type (must match AccountService rules). */
export const PAYMENT_MODES_BY_ACCOUNT: Record<string, { value: string; label: string }[]> = {
  CASH: [{ value: "CASH", label: "Cash" }],
  BANK: [
    { value: "BANK_TRANSFER", label: "Bank Transfer" },
    { value: "NEFT", label: "NEFT" },
    { value: "UPI", label: "UPI" },
  ],
  UPI: [{ value: "UPI", label: "UPI" }],
};

export function paymentModesFor(accountType?: string | null) {
  return PAYMENT_MODES_BY_ACCOUNT[String(accountType || "").toUpperCase()] || PAYMENT_MODES_BY_ACCOUNT.CASH;
}

/** Every mode an advance can be paid with (backend ADVANCE_PAYMENT_MODES). */
export const ADVANCE_PAYMENT_MODE_OPTIONS = [
  { value: "CASH", label: "Cash" },
  { value: "BANK_TRANSFER", label: "Bank Transfer" },
  { value: "NEFT", label: "NEFT" },
  { value: "UPI", label: "UPI" },
] as const;

/** Account types that can pay with `mode` (e.g. UPI → UPI or BANK accounts). */
export function accountTypesForMode(mode?: string | null): string[] {
  const m = String(mode || "").toUpperCase();
  if (!m) return Object.keys(PAYMENT_MODES_BY_ACCOUNT);
  return Object.entries(PAYMENT_MODES_BY_ACCOUNT).filter(([, modes]) => modes.some(x => x.value === m)).map(([type]) => type);
}

export const isModeAllowedForAccount = (mode?: string | null, accountType?: string | null) =>
  !!mode && paymentModesFor(accountType).some(m => m.value === String(mode).toUpperCase());

export interface AdvancePlan {
  /** How the partial advance is entered. */
  inputMode: "PERCENT" | "AMOUNT";
  percent: number;
  amount: number;
  accountId: string;
  paymentMode: string;
  reference: string;
  /** Balance of the selected account (for the insufficient-funds check). */
  accountBalance?: number | null;
}

export const DEFAULT_ADVANCE_PLAN: AdvancePlan = {
  inputMode: "PERCENT",
  percent: 30,
  amount: 0,
  accountId: "",
  paymentMode: "",
  reference: "",
  accountBalance: null,
};

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * What is paid now vs later for a PO.
 *   payable    PO total minus vendor credit applied
 *   payNow     fresh money paid at PO creation (advance)
 *   payLater   balance paid later (against delivery / bill)
 */
export function computePaymentPlan(opts: { total: number; creditApplied: number; terms?: string | null; plan: AdvancePlan }) {
  const total = r2(opts.total);
  const creditApplied = r2(Math.min(Math.max(0, opts.creditApplied), total));
  const payable = r2(Math.max(0, total - creditApplied));
  let payNow = 0;
  if (opts.terms === "ADVANCE_100") payNow = payable;
  else if (opts.terms === "ADVANCE_PARTIAL") {
    payNow = opts.plan.inputMode === "PERCENT"
      ? r2(payable * (Math.max(0, Number(opts.plan.percent) || 0) / 100))
      : r2(Math.max(0, Number(opts.plan.amount) || 0));
  }
  const payNowCapped = r2(Math.min(payNow, payable));
  return {
    total,
    creditApplied,
    payable,
    payNow: payNowCapped,
    payNowRequested: payNow,
    payLater: r2(Math.max(0, payable - payNowCapped)),
    payNowPercent: payable > 0 ? r2((payNowCapped / payable) * 100) : 0,
  };
}

/** Validation messages for the advance part of a new PO (empty = OK). */
export function advancePlanErrors(opts: { terms?: string | null; plan: AdvancePlan; payment: ReturnType<typeof computePaymentPlan> }): string[] {
  const { terms, plan, payment } = opts;
  const errs: string[] = [];
  if (!isAdvanceTerms(terms)) return errs;
  if (terms === "ADVANCE_PARTIAL") {
    if (payment.payable <= 0) {
      errs.push("Nothing is payable on this Purchase Order — choose another payment term.");
      return errs;
    }
    if (payment.payNowRequested <= 0) errs.push("Enter the advance amount to pay now.");
    else if (payment.payNowRequested >= payment.payable - 0.005) {
      errs.push(`Partial advance must be less than the amount payable (₹${payment.payable.toFixed(2)}). Use Advance Payment (100%) to pay in full.`);
    }
  }
  if (payment.payNow > 0) {
    if (!plan.accountId) errs.push("Select the account the advance is paid from.");
    else if (typeof plan.accountBalance === "number" && plan.accountBalance < payment.payNow - 0.005) {
      errs.push(`Insufficient balance in the selected account (₹${plan.accountBalance.toFixed(2)} available, ₹${payment.payNow.toFixed(2)} needed).`);
    }
    if (!plan.paymentMode) errs.push("Select the payment mode for the advance.");
  }
  return errs;
}
