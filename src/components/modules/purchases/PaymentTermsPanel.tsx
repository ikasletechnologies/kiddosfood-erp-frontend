"use client";

import { useEffect, useState } from "react";
import { clsx } from "clsx";
import { Banknote, CalendarClock, CheckCircle2, Info, Wallet } from "lucide-react";
import { usePurchaseOrder } from "@/context/PurchaseOrderContext";
import { accountsApi } from "@/lib/api";
import { formatCurrency } from "@/lib/utils";
import { DEFAULT_ADVANCE_PLAN, isAdvanceTerms, netDueDate, netTermDays, paymentTermsLabel } from "@/lib/po-payment-terms";
import AdvanceAccountFields, { type AdvanceAccount } from "./AdvanceAccountFields";

const NOOP = () => {};

type Account = AdvanceAccount;

const fmtDMY = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

const inputCls = "w-full h-10 border border-slate-200 dark:border-slate-700 rounded-lg px-3 text-xs font-semibold text-slate-800 dark:text-white bg-slate-50 dark:bg-slate-950 outline-none focus:border-[#f58220] focus:ring-2 focus:ring-orange-100 dark:focus:ring-orange-500/20";
const labelCls = "block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1.5";

/**
 * Payment section of the PO form. Shows, for the selected payment terms,
 * what is paid to the vendor now (advance) and what is paid later:
 *   Advance (Partial)  enter % or ₹ to pay now + account / mode / reference
 *   Advance (100%)     full payable amount paid now
 *   Immediate / Net n  nothing now; full amount on delivery / n days after
 */
export default function PaymentTermsPanel() {
  const ctx = usePurchaseOrder();
  const { paymentTerms, totals, expectedDeliveryDate, purchaseDate, editId } = ctx;
  const advancePlan = ctx.advancePlan ?? DEFAULT_ADVANCE_PLAN;
  const updateAdvancePlan = ctx.updateAdvancePlan ?? NOOP;
  const errors = ctx.errors ?? [];
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const advance = isAdvanceTerms(paymentTerms);
  const showInputs = advance && !editId;

  // Load accounts when an advance has to be paid (and on "Refresh").
  useEffect(() => {
    if (!showInputs) return;
    let stale = false;
    setAccountsLoading(true);
    setAccountsError(null);
    accountsApi.getAll()
      .then(res => {
        if (stale) return;
        const raw = Array.isArray(res.data) ? res.data : res.data?.data || res.data?.accounts || [];
        const list: Account[] = raw
          .filter((a: any) => !a.status || a.status === "ACTIVE")
          .map((a: any) => ({ ...a, type: String(a.type || "").toUpperCase(), balance: Number(a.balance) || 0 }));
        setAccounts(list);
      })
      .catch((e: any) => {
        if (stale) return;
        setAccounts([]);
        setAccountsError(e?.response?.status === 403
          ? "You don't have access to company accounts."
          : e?.response?.data?.error || "Failed to load accounts.");
      })
      .finally(() => { if (!stale) setAccountsLoading(false); });
    return () => { stale = true; };
  }, [showInputs, reloadKey]);

  // Keep the selected account's balance in sync (used for the funds check).
  useEffect(() => {
    if (!advancePlan.accountId) return;
    const acc = accounts.find(a => a.id === advancePlan.accountId);
    if (acc && acc.balance !== advancePlan.accountBalance) updateAdvancePlan({ accountBalance: acc.balance });
  }, [accounts, advancePlan.accountId, advancePlan.accountBalance, updateAdvancePlan]);

  if (!paymentTerms) {
    return (
      <div className="flex items-center gap-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
        <Info size={14} className="shrink-0" /> Payment terms are required. Select them above to plan the vendor payment (pay now / pay later).
      </div>
    );
  }

  const dueDays = netTermDays(paymentTerms);
  const dueBase = expectedDeliveryDate || purchaseDate;
  const dueDate = netDueDate(dueBase, paymentTerms);
  const advanceErrors = showInputs ? errors.filter(e => /advance|account|payment mode|Insufficient|payable/i.test(e)) : [];
  const payNow = totals.advanceNow || 0;
  const alreadyPaid = totals.alreadyPaid || 0;
  const payLater = totals.balanceDue || 0;
  const payable = totals.amountPayable ?? totals.total;
  const payNowPct = payable > 0 ? Math.round((payNow / payable) * 1000) / 10 : 0;

  const laterLabel = dueDays !== null
    ? (dueDate ? `Due by ${fmtDMY(dueDate)} (${dueDays} days after ${expectedDeliveryDate ? "delivery" : "PO date"})` : `Due ${dueDays} days after delivery`)
    : payLater <= 0 && totals.total > 0 ? "Nothing left to pay" : "Payable on delivery / against the vendor bill";

  return (
    <div className="space-y-4">
      {/* Pay now / pay later tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">PO total</p>
          <p className="text-base font-black font-mono text-slate-900 dark:text-white mt-0.5">{formatCurrency(totals.total)}</p>
          {totals.appliedAdvance > 0 && (
            <p className="text-[10px] text-emerald-600 font-semibold mt-0.5">-{formatCurrency(totals.appliedAdvance)} vendor credit applied</p>
          )}
        </div>
        {editId ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1"><Wallet size={11} /> Already paid</p>
            <p className="text-base font-black font-mono text-slate-900 dark:text-white mt-0.5">{formatCurrency(alreadyPaid)}</p>
          </div>
        ) : (
        <div className={clsx("rounded-xl border px-4 py-3", payNow > 0 ? "border-orange-200 dark:border-orange-900/50 bg-orange-50/60 dark:bg-orange-950/20" : "border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40")}>
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1"><Wallet size={11} /> Pay now (advance)</p>
          <p className={clsx("text-base font-black font-mono mt-0.5", payNow > 0 ? "text-[#f58220]" : "text-slate-400")}>{formatCurrency(payNow)}</p>
          {payNow > 0 && <p className="text-[10px] text-slate-500 mt-0.5">{payNowPct}% of payable</p>}
        </div>
        )}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-4 py-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1"><CalendarClock size={11} /> Pay later (balance)</p>
          <p className="text-base font-black font-mono text-slate-900 dark:text-white mt-0.5">{formatCurrency(payLater)}</p>
          <p className="text-[10px] text-slate-500 mt-0.5">{laterLabel}</p>
        </div>
      </div>

      {advance && editId && (
        <p className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Info size={14} className="shrink-0 mt-0.5" />
          Advances on an existing Purchase Order are recorded from Purchase Orders → View details → Pay advance / installment.
        </p>
      )}

      {showInputs && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {paymentTerms === "ADVANCE_PARTIAL" ? (
            <div>
              <label className={labelCls} htmlFor="po-advance-value">Advance to pay now <span className="text-rose-500">*</span></label>
              <div className="flex gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0" role="group" aria-label="Advance input type">
                  {(["PERCENT", "AMOUNT"] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={advancePlan.inputMode === mode}
                      onClick={() => updateAdvancePlan(mode === "AMOUNT" ? { inputMode: mode, amount: payNow } : { inputMode: mode })}
                      className={clsx("px-3 h-10 text-xs font-bold", advancePlan.inputMode === mode ? "bg-[#f58220] text-white" : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300")}
                    >
                      {mode === "PERCENT" ? "%" : "₹"}
                    </button>
                  ))}
                </div>
                <input
                  id="po-advance-value"
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  className={inputCls}
                  value={advancePlan.inputMode === "PERCENT" ? (advancePlan.percent || "") : (advancePlan.amount || "")}
                  placeholder={advancePlan.inputMode === "PERCENT" ? "e.g. 30" : "e.g. 5000"}
                  onChange={e => {
                    const v = Number(e.target.value);
                    const n = Number.isFinite(v) ? Math.max(0, v) : 0;
                    updateAdvancePlan(advancePlan.inputMode === "PERCENT" ? { percent: Math.min(n, 100) } : { amount: n });
                  }}
                />
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[25, 50, 75].map(p => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => updateAdvancePlan({ inputMode: "PERCENT", percent: p })}
                    className={clsx(
                      "px-2.5 py-1 rounded-md text-[11px] font-bold border",
                      advancePlan.inputMode === "PERCENT" && advancePlan.percent === p
                        ? "bg-orange-50 border-[#f58220] text-[#f58220] dark:bg-orange-950/30"
                        : "border-slate-200 dark:border-slate-700 text-slate-500 hover:border-[#f58220]"
                    )}
                  >
                    {p}%
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div>
              <span className={labelCls}>Advance to pay now</span>
              <div className="h-10 flex items-center gap-2 px-3 rounded-lg border border-orange-200 dark:border-orange-900/50 bg-orange-50/60 dark:bg-orange-950/20 text-xs font-bold text-[#f58220]">
                <CheckCircle2 size={14} /> Full payable amount · {formatCurrency(payNow)}
              </div>
            </div>
          )}

          <AdvanceAccountFields
            idPrefix="po-advance"
            accounts={accounts}
            accountId={advancePlan.accountId}
            paymentMode={advancePlan.paymentMode}
            loading={accountsLoading}
            loadError={accountsError}
            onReload={() => setReloadKey(k => k + 1)}
            inputCls={inputCls}
            labelCls={labelCls}
            onChange={({ accountId, paymentMode, account }) => updateAdvancePlan({ accountId, paymentMode, accountBalance: account ? account.balance : null })}
          />

          <div>
            <label className={labelCls} htmlFor="po-advance-ref">Reference / UTR (optional)</label>
            <input
              id="po-advance-ref"
              className={inputCls}
              maxLength={120}
              placeholder="e.g. UTR / cheque / receipt no."
              value={advancePlan.reference}
              onChange={e => updateAdvancePlan({ reference: e.target.value })}
            />
          </div>
        </div>
      )}

      {showInputs && payNow > 0 && advanceErrors.length === 0 && (
        <p className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <Banknote size={14} className="shrink-0 mt-0.5 text-[#f58220]" />
          {formatCurrency(payNow)} will be paid to the vendor when you click Create PO (recorded as an advance against this PO).
          The balance of {formatCurrency(payLater)} is paid later against the vendor bill or as installments from PO details.
        </p>
      )}
      {advanceErrors.length > 0 && (
        <ul role="alert" className="space-y-0.5">
          {advanceErrors.map(e => <li key={e} className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">{e}</li>)}
        </ul>
      )}
      <p className="sr-only" aria-live="polite">{paymentTermsLabel(paymentTerms)}: pay now {formatCurrency(payNow)}, pay later {formatCurrency(payLater)}</p>
    </div>
  );
}
