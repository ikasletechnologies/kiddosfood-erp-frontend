"use client";

import { RefreshCw } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { ADVANCE_PAYMENT_MODE_OPTIONS, accountTypesForMode, isModeAllowedForAccount, paymentModesFor } from "@/lib/po-payment-terms";

export interface AdvanceAccount { id: string; name: string; type: string; balance: number; status?: string }

const TYPE_LABEL: Record<string, string> = { CASH: "Cash", BANK: "Bank", UPI: "UPI" };

interface Props {
  idPrefix: string;
  accounts: AdvanceAccount[];
  accountId: string;
  paymentMode: string;
  onChange: (next: { accountId: string; paymentMode: string; account: AdvanceAccount | undefined }) => void;
  loading?: boolean;
  loadError?: string | null;
  onReload?: () => void;
  inputCls: string;
  labelCls: string;
  required?: boolean;
}

/**
 * "Payment mode" + "Paid from account" dropdowns for a vendor advance.
 * Both can be picked in any order: a mode narrows the accounts to the types
 * that can pay with it (Cash → cash drawer, NEFT / Bank Transfer → bank,
 * UPI → UPI or bank), and an account switches the mode to one it supports.
 */
export default function AdvanceAccountFields({
  idPrefix, accounts, accountId, paymentMode, onChange, loading, loadError, onReload, inputCls, labelCls, required = true,
}: Props) {
  const account = accounts.find(a => a.id === accountId);
  const allowedTypes = accountTypesForMode(paymentMode);
  const req = required ? <span className="text-rose-500"> *</span> : null;

  const pickMode = (mode: string) => {
    // Keep the account if it can pay with the new mode, otherwise auto-pick
    // the only compatible account (if exactly one) or clear it.
    const keep = account && isModeAllowedForAccount(mode, account.type) ? account : undefined;
    const compatible = accounts.filter(a => isModeAllowedForAccount(mode, a.type));
    const next = keep || (compatible.length === 1 ? compatible[0] : undefined);
    onChange({ paymentMode: mode, accountId: next?.id || "", account: next });
  };

  const pickAccount = (id: string) => {
    const acc = accounts.find(a => a.id === id);
    const mode = !acc ? paymentMode
      : isModeAllowedForAccount(paymentMode, acc.type) ? paymentMode
      : paymentModesFor(acc.type)[0]?.value || "";
    onChange({ accountId: id, paymentMode: mode, account: acc });
  };

  const accountPlaceholder = loading ? "Loading accounts…"
    : loadError ? "Could not load accounts"
    : !accounts.length ? "No active accounts"
    : paymentMode && !accounts.some(a => allowedTypes.includes(a.type)) ? `No ${allowedTypes.map(t => TYPE_LABEL[t] || t).join(" / ")} account`
    : "Select account";

  return (
    <>
      <div>
        <label className={labelCls} htmlFor={`${idPrefix}-mode`}>Payment mode{req}</label>
        <select id={`${idPrefix}-mode`} className={inputCls} value={paymentMode} onChange={e => pickMode(e.target.value)}>
          <option value="">Select payment mode</option>
          {ADVANCE_PAYMENT_MODE_OPTIONS.map(m => (
            <option key={m.value} value={m.value} disabled={!!account && !isModeAllowedForAccount(m.value, account.type)}>
              {m.label}{account && !isModeAllowedForAccount(m.value, account.type) ? ` (not for ${TYPE_LABEL[account.type] || account.type} account)` : ""}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className={labelCls} htmlFor={`${idPrefix}-account`}>Paid from account{req}</label>
        <select id={`${idPrefix}-account`} className={inputCls} value={accountId} disabled={loading} onChange={e => pickAccount(e.target.value)}>
          <option value="">{accountPlaceholder}</option>
          {accounts.map(a => {
            const fits = !paymentMode || allowedTypes.includes(a.type);
            return (
              <option key={a.id} value={a.id} disabled={!fits}>
                {a.name} ({TYPE_LABEL[a.type] || a.type}) · {formatCurrency(a.balance)}
              </option>
            );
          })}
        </select>
        {(loadError || (!loading && !accounts.length)) && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mt-1">
            <span className={loadError ? "text-rose-600" : undefined}>{loadError || "Add a Cash / Bank / UPI account to pay advances."}</span>
            <a href="/banking/accounts" target="_blank" rel="noreferrer" className="font-bold text-[#f58220] hover:underline">+ Add account</a>
            {onReload && (
              <button type="button" onClick={onReload} className="inline-flex items-center gap-1 font-bold text-[#f58220] hover:underline">
                <RefreshCw size={11} /> Refresh
              </button>
            )}
          </p>
        )}
      </div>
    </>
  );
}
