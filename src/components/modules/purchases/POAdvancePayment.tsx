"use client";

import { useState } from "react";
import { toast } from "react-hot-toast";
import { Wallet } from "lucide-react";
import { purchaseOrdersApi } from "@/lib/api";
import { formatCurrency } from "@/lib/utils";
import AdvanceAccountFields from "./AdvanceAccountFields";

/** Open POs can take advances / installments before the goods are billed. */
export const PO_ADVANCE_STATUSES = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "ORDERED", "SENT", "PARTIALLY_RECEIVED"];

interface Props {
  po: { id: string; status: string; totalAmount: number; paid?: number | null };
  accounts: Array<{ id: string; name: string; type: string; balance: number; status?: string }>;
  onPaid: (updatedPO: any) => void;
}

const inputCls = "w-full h-9 border border-slate-200 dark:border-white/10 rounded-lg px-2.5 text-xs font-semibold text-slate-800 dark:text-white bg-white dark:bg-[#13151f] outline-none focus:border-[#f58220] focus:ring-2 focus:ring-orange-100 dark:focus:ring-orange-500/20";

/**
 * "Pay advance / installment" for an open Purchase Order: part of the
 * balance is paid to the vendor now (e.g. 30% before dispatch, 40% on
 * dispatch). Uses PATCH /api/purchase-orders/:id/advance, which moves real
 * money from the account, reserves it against the PO and is bounded by the
 * PO's unpaid balance.
 */
export default function POAdvancePayment({ po, accounts, onPaid }: Props) {
  const unpaid = Math.max(0, Math.round(((Number(po.totalAmount) || 0) - (Number(po.paid) || 0)) * 100) / 100);
  const activeAccounts = accounts
    .filter(a => !a.status || a.status === "ACTIVE")
    .map(a => ({ ...a, type: String(a.type || "").toUpperCase(), balance: Number(a.balance) || 0 }));
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [paymentMode, setPaymentMode] = useState("");
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);

  if (!PO_ADVANCE_STATUSES.includes(po.status) || unpaid <= 0.01) return null;

  const account = activeAccounts.find(a => a.id === accountId);
  const value = Number(amount);
  const error = !amount ? null
    : !Number.isFinite(value) || value <= 0 ? "Enter an amount greater than zero."
    : value > unpaid + 0.005 ? `Cannot exceed the unpaid balance of ${formatCurrency(unpaid)}.`
    : account && account.balance < value ? `Only ${formatCurrency(account.balance)} available in ${account.name}.`
    : null;
  const canPay = !!amount && !error && !!accountId && !!paymentMode && !saving;

  const pay = async () => {
    if (!canPay) return;
    setSaving(true);
    try {
      const res = await purchaseOrdersApi.recordAdvance(po.id, { amount: value, accountId, paymentMode, reference: reference.trim() || undefined });
      toast.success(`Advance of ${formatCurrency(value)} paid. Balance ${formatCurrency(Math.max(0, unpaid - value))}.`);
      setAmount("");
      setReference("");
      onPaid(res.data);
    } catch (e: any) {
      toast.error(e?.response?.data?.error || "Failed to record the advance payment.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-4 rounded-xl border border-orange-200 dark:border-orange-900/40 bg-orange-50/40 dark:bg-orange-950/10 p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5"><Wallet size={14} className="text-[#f58220]" /> Pay advance / installment</p>
        <span className="text-[11px] text-slate-500">Unpaid <span className="font-bold text-rose-600">{formatCurrency(unpaid)}</span></span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor={`po-adv-amt-${po.id}`} className="block text-[10px] font-semibold text-slate-500 mb-1">Amount (₹)</label>
          <div className="flex gap-1.5">
            <input id={`po-adv-amt-${po.id}`} type="number" min={0} step="any" inputMode="decimal" className={inputCls} value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" />
            <button type="button" onClick={() => setAmount(String(unpaid))} className="shrink-0 px-2 rounded-lg border border-slate-200 dark:border-white/10 text-[10px] font-bold text-[#f58220] hover:border-[#f58220]">Full</button>
          </div>
        </div>
        <AdvanceAccountFields
          idPrefix={`po-adv-${po.id}`}
          accounts={activeAccounts}
          accountId={accountId}
          paymentMode={paymentMode}
          required={false}
          inputCls={inputCls}
          labelCls="block text-[10px] font-semibold text-slate-500 mb-1"
          onChange={next => { setAccountId(next.accountId); setPaymentMode(next.paymentMode); }}
        />
        <div>
          <label htmlFor={`po-adv-ref-${po.id}`} className="block text-[10px] font-semibold text-slate-500 mb-1">Reference / UTR (optional)</label>
          <input id={`po-adv-ref-${po.id}`} className={inputCls} maxLength={120} value={reference} onChange={e => setReference(e.target.value)} placeholder="UTR / receipt no." />
        </div>
      </div>
      {error && <p role="alert" className="text-[11px] font-semibold text-rose-600">{error}</p>}
      <button
        type="button"
        onClick={pay}
        disabled={!canPay}
        className="w-full sm:w-auto px-4 py-2 rounded-lg bg-[#f58220] hover:bg-[#e8740e] text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {saving ? "Paying…" : `Pay ${amount && !error ? formatCurrency(value) : "advance"}`}
      </button>
    </div>
  );
}
