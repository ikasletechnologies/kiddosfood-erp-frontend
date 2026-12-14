import { purchaseReturnTotals } from "@/lib/purchase-return-totals";
import { useState } from "react";
import { Check, X } from "lucide-react";
import { clsx } from "clsx";
import { GRN_RETURN_STEPS, grnReturnStepIndex, RETURN_STATUS_STYLE, returnStatusLabel } from "@/lib/purchase-return-status";

export type ReturnUpdate = { reason?: string; dispatchedAt?: string; dispatchReference?: string; vendorAcknowledgedAt?: string; creditNoteRef?: string };

const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-IN") : "—");
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const inputCls = "w-full rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#13151f] px-3 py-2 text-sm text-gray-900 dark:text-white outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100 dark:focus:ring-purple-950/40";
const primaryBtn = "flex-[2] py-3.5 text-xs font-black uppercase tracking-widest text-white bg-purple-600 shadow-lg shadow-purple-600/20 rounded-xl hover:bg-purple-700 transition-all disabled:cursor-not-allowed disabled:opacity-50";
const secondaryBtn = "flex-1 py-3.5 text-xs font-black uppercase tracking-widest text-gray-600 dark:text-slate-300 bg-white dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl hover:bg-gray-50 dark:hover:bg-white/10 transition-colors disabled:opacity-50";

export default function PurchaseReturnDetailsModal({ data, onClose, onUpdateStatus }: {
  data: any;
  onClose: () => void;
  onUpdateStatus: (id: string, status: string, extra?: ReturnUpdate) => Promise<void> | void;
}) {
  const isGRN = data.returnSource === "GRN_REJECTION";
  const [returnReason, setReturnReason] = useState(data.reason === "PENDING_RETURN_REASON" ? "" : (data.reason || ""));
  const [dispatchDate, setDispatchDate] = useState(todayISO());
  const [dispatchRef, setDispatchRef] = useState("");
  const [creditNoteRef, setCreditNoteRef] = useState("");
  const [busy, setBusy] = useState(false);
  const style = RETURN_STATUS_STYLE[data.status] || RETURN_STATUS_STYLE.CANCELLED;
  const step = grnReturnStepIndex(data.status);
  const replacementReceived = (data.items || []).some((i: any) => (i.replacementReceivedQty || 0) > 0);

  const run = async (status: string, extra?: ReturnUpdate) => {
    setBusy(true);
    try { await onUpdateStatus(data.id, status, extra); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm animate-in fade-in" role="dialog" aria-modal="true" aria-label={`Purchase return ${data.returnNumber}`}>
      <div className="w-full max-w-xl bg-white dark:bg-[#12141c] h-full shadow-2xl flex flex-col animate-in slide-in-from-right-full duration-300 border-l border-gray-100 dark:border-white/10">

        <div className="p-6 border-b border-gray-100 dark:border-white/10 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-black tracking-tight text-gray-900 dark:text-white">PURCHASE RETURN <span className="text-orange-600 dark:text-orange-400">#{data.returnNumber}</span></h2>
            {isGRN ? (
              <p className="text-[10px] font-black tracking-widest text-purple-600 dark:text-purple-400 uppercase mt-1 bg-purple-50 dark:bg-purple-950/30 inline-block px-2 py-0.5 rounded border border-purple-100 dark:border-purple-900/40">AUTO-GENERATED FROM GRN REJECTION</p>
            ) : (
              <p className="text-[10px] font-black tracking-widest text-gray-500 dark:text-slate-400 uppercase mt-1 bg-gray-50 dark:bg-white/5 inline-block px-2 py-0.5 rounded border border-gray-200 dark:border-white/10">NORMAL PURCHASE RETURN</p>
            )}
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 bg-gray-50 dark:bg-white/5 rounded-full hover:bg-gray-100 dark:hover:bg-white/10 text-gray-400 dark:text-slate-400">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
          {/* Lifecycle tracker (GRN rejection returns) */}
          {isGRN && data.status !== "CANCELLED" && (
            <ol className="grid grid-cols-6 gap-1" aria-label="Return progress">
              {GRN_RETURN_STEPS.map((s, i) => {
                const done = i < step || data.status === "COMPLETED";
                const current = i === step && data.status !== "COMPLETED";
                const label = s.key === "RESOLUTION" && data.resolution ? (data.resolution === "CREDIT" ? "Credit" : "Replacement") : s.label;
                return (
                  <li key={s.key} className="flex flex-col items-center text-center gap-1" aria-current={current ? "step" : undefined}>
                    <span className={clsx("w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black border",
                      done ? "bg-emerald-500 border-emerald-500 text-white" : current ? "bg-purple-600 border-purple-600 text-white" : "bg-white dark:bg-white/5 border-gray-300 dark:border-white/10 text-gray-400")}>
                      {done ? <Check size={12} /> : i + 1}
                    </span>
                    <span className={clsx("text-[9px] font-bold leading-tight", current ? "text-purple-700 dark:text-purple-300" : "text-gray-500 dark:text-slate-400")}>{label}</span>
                  </li>
                );
              })}
            </ol>
          )}

          {/* Header Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50 dark:bg-white/5 rounded-2xl p-4 sm:p-5 border border-gray-100 dark:border-white/5">
            <div>
              <p className="text-[10px] font-black tracking-widest text-gray-400 dark:text-slate-400 uppercase mb-1">Vendor</p>
              <p className="font-bold text-sm text-gray-900 dark:text-white">{data.vendor?.name}</p>
              <p className="text-[11px] text-gray-500 dark:text-slate-400 font-medium">{data.vendor?.contact}</p>
            </div>
            <div>
              <p className="text-[10px] font-black tracking-widest text-gray-400 dark:text-slate-400 uppercase mb-1">Created</p>
              <p className="font-bold text-sm text-gray-900 dark:text-white">{fmt(data.createdAt)}</p>
            </div>
            {data.procurementOrderId && (
              <div>
                <p className="text-[10px] font-black tracking-widest text-gray-400 dark:text-slate-400 uppercase mb-1">Purchase Order</p>
                <p className="font-bold text-sm text-gray-900 dark:text-white">{data.procurementOrder?.poNumber || "—"}</p>
              </div>
            )}
            {data.goodsReceipt && (
              <div>
                <p className="text-[10px] font-black tracking-widest text-gray-400 dark:text-slate-400 uppercase mb-1">Linked GRN</p>
                <a href={`/purchases/grn?grnId=${data.goodsReceipt.id}`} className="font-bold font-mono text-sm text-blue-600 dark:text-blue-400 hover:underline">{data.goodsReceipt.grnNumber || "Open GRN"}</a>
              </div>
            )}
            <div>
              <p className="text-[10px] font-black tracking-widest text-gray-400 dark:text-slate-400 uppercase mb-1">Status</p>
              <span className={clsx("px-2 py-1 rounded text-[10px] font-black uppercase tracking-widest border inline-block mt-0.5", style.color, style.bg, style.border)}>
                {returnStatusLabel(data.status)}
              </span>
            </div>
            {isGRN && (
              <div className="text-[11px] text-gray-600 dark:text-slate-300 space-y-0.5">
                <p className="text-[10px] font-black tracking-widest text-gray-400 dark:text-slate-400 uppercase mb-1">Tracking</p>
                <p>Approved: {fmt(data.approvedAt)}</p>
                <p>Dispatched: {fmt(data.dispatchedAt)}{data.dispatchReference ? ` · ${data.dispatchReference}` : ""}</p>
                <p>Vendor acknowledged: {fmt(data.vendorAcknowledgedAt)}</p>
                <p>Resolution: {data.resolution === "CREDIT" ? `Credit${data.creditNoteRef ? ` (${data.creditNoteRef})` : ""}` : data.resolution === "REPLACEMENT" ? "Replacement" : "—"}</p>
                <p>Resolved: {fmt(data.completedAt)}</p>
              </div>
            )}
          </div>

          {isGRN ? (
            <div className="bg-purple-50 dark:bg-purple-950/30 border border-purple-100 dark:border-purple-900/40 rounded-xl p-4">
              <p className="text-xs font-bold text-purple-800 dark:text-purple-300">GRN REJECTION</p>
              <p className="text-[11px] text-purple-600 dark:text-purple-400 mt-1">
                Rejected goods never entered inventory and were never billed, so no stock deduction or vendor ledger entry is made.
                Each step below records the physical return; creating the return does not mean the goods have left.
              </p>
            </div>
          ) : (
            <div className="bg-orange-50 dark:bg-orange-950/30 border border-orange-100 dark:border-orange-900/40 rounded-xl p-4">
              <p className="text-xs font-bold text-orange-800 dark:text-orange-300">NORMAL PURCHASE RETURN</p>
              <p className="text-[11px] text-orange-600 dark:text-orange-400 mt-1">Confirming this return will apply an inventory deduction (RETURN_OUT).</p>
            </div>
          )}

          {isGRN && (
            <div className="space-y-2">
              <label htmlFor="return-reason" className="block text-xs font-black tracking-widest text-gray-500 dark:text-slate-400 uppercase">
                Return Reason {data.status === "PENDING" && <span className="text-rose-500">*</span>}
              </label>
              {data.status === "PENDING" ? (
                <textarea id="return-reason" value={returnReason} onChange={e => setReturnReason(e.target.value)} rows={3} maxLength={500}
                  placeholder="Damage / rejection reason for the vendor..." className={clsx(inputCls, "resize-none")} />
              ) : (
                <p className="rounded-xl border border-gray-100 dark:border-white/10 bg-gray-50 dark:bg-white/5 px-3 py-2.5 text-sm text-gray-800 dark:text-slate-200">{returnReason || "—"}</p>
              )}
            </div>
          )}

          {/* Items */}
          <div>
            <h3 className="text-xs font-black tracking-widest text-gray-400 dark:text-slate-400 uppercase mb-3">Return Items</h3>
            <div className="border border-gray-100 dark:border-white/10 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[420px]">
                  <thead className="bg-gray-50 dark:bg-white/5 border-b border-gray-100 dark:border-white/10">
                    <tr>
                      <th className="px-4 py-3 text-left text-[10px] font-black text-gray-500 dark:text-slate-400 uppercase tracking-widest">Material</th>
                      <th className="px-4 py-3 text-right text-[10px] font-black text-gray-500 dark:text-slate-400 uppercase tracking-widest">{isGRN ? "Rejected" : "Returned"}</th>
                      {data.resolution === "REPLACEMENT" && <th className="px-4 py-3 text-right text-[10px] font-black text-gray-500 dark:text-slate-400 uppercase tracking-widest">Replaced</th>}
                      <th className="px-4 py-3 text-right text-[10px] font-black text-gray-500 dark:text-slate-400 uppercase tracking-widest">Rate</th>
                      <th className="px-4 py-3 text-right text-[10px] font-black text-gray-500 dark:text-slate-400 uppercase tracking-widest">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50 dark:divide-white/5">
                    {data.items?.map((item: any) => (
                      <tr key={item.id}>
                        <td className="px-4 py-3 font-bold text-gray-900 dark:text-white">
                          {item.itemName}
                          {item.reason && <span className="block text-[11px] font-normal text-rose-600 dark:text-rose-400">{item.reason}</span>}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="font-black bg-gray-100 dark:bg-white/10 text-gray-800 dark:text-slate-200 px-2 py-0.5 rounded text-xs">{item.quantity} {item.unit}</span>
                        </td>
                        {data.resolution === "REPLACEMENT" && (
                          <td className="px-4 py-3 text-right text-xs font-bold text-fuchsia-600 dark:text-fuchsia-400">{item.replacementReceivedQty || 0} / {item.quantity}</td>
                        )}
                        <td className="px-4 py-3 text-right font-medium text-gray-500 dark:text-slate-400">₹{item.rate?.toLocaleString()}</td>
                        <td className="px-4 py-3 text-right font-bold text-orange-600 dark:text-orange-400">₹{item.totalAmount?.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-4 pt-3 flex justify-between text-xs text-gray-500 dark:text-slate-400"><span>Return Goods Value</span><span>₹{purchaseReturnTotals(data).goods.toLocaleString("en-IN")}</span></div>
              <div className="px-4 py-2 flex justify-between text-xs text-gray-500 dark:text-slate-400"><span>Return GST</span><span>₹{purchaseReturnTotals(data).gst.toLocaleString("en-IN")}</span></div>
              <div className="bg-gray-50 dark:bg-white/5 p-4 border-t border-gray-100 dark:border-white/10 flex justify-between items-center">
                <span className="text-[11px] font-black uppercase tracking-widest text-gray-500 dark:text-slate-400">{isGRN ? "Rejected Goods Value (not billed)" : "Total Return Credit"}</span>
                <span className="text-xl font-black text-gray-900 dark:text-white">₹{purchaseReturnTotals(data).credit.toLocaleString("en-IN")}</span>
              </div>
            </div>
          </div>

          {/* Step inputs */}
          {isGRN && data.status === "APPROVED" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="dispatch-date" className="block text-[11px] font-bold text-gray-500 mb-1">Dispatch date</label>
                <input id="dispatch-date" type="date" max={todayISO()} value={dispatchDate} onChange={e => setDispatchDate(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label htmlFor="dispatch-ref" className="block text-[11px] font-bold text-gray-500 mb-1">Return reference (LR / gate pass)</label>
                <input id="dispatch-ref" maxLength={120} value={dispatchRef} onChange={e => setDispatchRef(e.target.value)} className={inputCls} placeholder="Optional" />
              </div>
            </div>
          )}
          {isGRN && data.status === "CREDIT_PENDING" && (
            <div>
              <label htmlFor="credit-note" className="block text-[11px] font-bold text-gray-500 mb-1">Vendor credit note reference</label>
              <input id="credit-note" maxLength={120} value={creditNoteRef} onChange={e => setCreditNoteRef(e.target.value)} className={inputCls} placeholder="Vendor's credit note no. (optional)" />
              <p className="text-[11px] text-gray-500 mt-1">Recorded for reference only — the rejected goods were never billed, so no ledger entry is posted.</p>
            </div>
          )}
          {isGRN && data.status === "REPLACEMENT_PENDING" && (
            <p className="text-[11px] text-fuchsia-700 dark:text-fuchsia-300 bg-fuchsia-50 dark:bg-fuchsia-950/30 border border-fuchsia-100 dark:border-fuchsia-900/40 rounded-xl p-3">
              Waiting for replacement goods. Receive them on the GRN screen as a <strong>Replacement delivery</strong> for {data.procurementOrder?.poNumber || "this PO"};
              this return completes automatically once every rejected unit is replaced.{" "}
              {data.procurementOrderId && <a className="underline font-semibold" href={`/purchases/grn?poId=${data.procurementOrderId}`}>Open GRN screen</a>}
            </p>
          )}
        </div>

        {/* Actions */}
        {isGRN ? (
          data.status !== "COMPLETED" && data.status !== "CANCELLED" && (
            <div className="p-5 border-t border-gray-100 dark:border-white/10 bg-gray-50 dark:bg-white/[0.02] flex flex-wrap gap-3">
              {data.status === "PENDING" && (
                <button type="button" disabled={busy || !returnReason.trim()} onClick={() => run("APPROVED", { reason: returnReason.trim() })} className={primaryBtn}>
                  Approve Return (ready to dispatch)
                </button>
              )}
              {data.status === "APPROVED" && (
                <button type="button" disabled={busy} className={primaryBtn}
                  onClick={() => run("RETURNED_TO_VENDOR", { dispatchedAt: dispatchDate ? new Date(`${dispatchDate}T12:00:00`).toISOString() : undefined, dispatchReference: dispatchRef.trim() || undefined })}>
                  Mark Returned to Vendor
                </button>
              )}
              {data.status === "RETURNED_TO_VENDOR" && (
                <button type="button" disabled={busy} onClick={() => run("VENDOR_ACKNOWLEDGED")} className={secondaryBtn}>Vendor Acknowledged</button>
              )}
              {(data.status === "RETURNED_TO_VENDOR" || data.status === "VENDOR_ACKNOWLEDGED") && (
                <>
                  <button type="button" disabled={busy} onClick={() => run("CREDIT_PENDING")} className={secondaryBtn}>Vendor Will Credit</button>
                  <button type="button" disabled={busy} onClick={() => run("REPLACEMENT_PENDING")} className={primaryBtn}>Vendor Will Replace</button>
                </>
              )}
              {data.status === "CREDIT_PENDING" && (
                <button type="button" disabled={busy} onClick={() => run("COMPLETED", { creditNoteRef: creditNoteRef.trim() || undefined })} className={primaryBtn}>
                  Credit Received — Complete
                </button>
              )}
              {data.status === "REPLACEMENT_PENDING" && !replacementReceived && (
                <button type="button" disabled={busy} onClick={() => run("CREDIT_PENDING")} className={secondaryBtn}>Switch to Credit</button>
              )}
            </div>
          )
        ) : data.status === "PENDING" && (
          <div className="p-6 border-t border-gray-100 dark:border-white/10 bg-gray-50 dark:bg-white/[0.02] flex gap-3">
            <button type="button" disabled={busy} onClick={() => run("CANCELLED")} className={secondaryBtn}>Cancel Return</button>
            <button type="button" disabled={busy} onClick={() => run("COMPLETED")}
              className="flex-[2] py-4 text-xs font-black uppercase tracking-widest text-white bg-orange-600 shadow-lg shadow-orange-600/20 rounded-xl hover:bg-orange-700 transition-all disabled:opacity-50">
              Confirm Return
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
