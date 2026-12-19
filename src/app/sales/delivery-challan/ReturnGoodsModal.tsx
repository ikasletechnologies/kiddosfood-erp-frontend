"use client";

import { useState } from "react";
import { salesApi } from "@/lib/api";
import { safeRandomUUID } from "@/lib/uuid";

const RETURN_REASONS = ["Unused Goods", "Demo Completed", "Sample Returned", "Excess Quantity", "Customer Rejected", "Damaged", "Wrong Product", "Replacement Return", "Job Work Returned", "Other"];
const RETURN_CONDITIONS = ["GOOD", "DAMAGED", "EXPIRED", "REJECTED", "QUARANTINE"];

export function ReturnGoodsModal({ challan, onClose, onReturned, showToast }: { challan: any; onClose: () => void; onReturned: () => void; showToast: (msg: string, type?: any) => void }) {
  const [reason, setReason] = useState(RETURN_REASONS[0]);
  const [otherReason, setOtherReason] = useState("");
  const [condition, setCondition] = useState("GOOD");
  const [qtyByItem, setQtyByItem] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [idempotencyKey] = useState(safeRandomUUID);

  const items = (challan.items || []) as any[];

  const submit = async () => {
    const lines = items
      .map(it => ({ challanItemId: it.id, quantity: Number(qtyByItem[it.id] || 0) }))
      .filter(l => l.quantity > 0);
    if (lines.length === 0) {
      showToast("Enter a return quantity for at least one item", "error");
      return;
    }
    setSaving(true);
    try {
      let ret: any;
      try {
        const res = await salesApi.createDeliveryChallanReturn({
          challanId: challan.id,
          reason,
          otherReason: reason === "Other" ? (otherReason || undefined) : undefined,
          items: lines,
          idempotencyKey,
        });
        ret = (res as any).data;
      } catch (e: any) {
        showToast(e?.response?.data?.error || e?.response?.data?.message || "Failed to record return", "error");
        return;
      }

      const itemConditions = (ret.items || []).map((ri: any) => ({ returnItemId: ri.id, condition }));
      try {
        const receiveRes = await salesApi.receiveDeliveryChallanReturn(ret.id, itemConditions);
        const receivedItems = (receiveRes as any)?.data?.items || [];
        const recallFlagged = receivedItems.some((ri: any) => !!ri.recallId);
        if (recallFlagged) {
          showToast(
            `Return ${ret.returnNumber} recorded — one or more items traced back to a RECALLED batch and were kept in quarantine, not restocked as saleable, regardless of the condition selected.`,
            "warning"
          );
        } else {
          showToast(`Return ${ret.returnNumber} recorded`, "success");
        }
      } catch (e: any) {
        if (e?.response?.status === 403) {
          showToast(`Return ${ret.returnNumber} sent. The sender must receive it to update stock.`, "success");
        } else {
          const serverMsg = e?.response?.data?.error || e?.response?.data?.message || e?.message || "Unknown error";
          showToast(`Return ${ret.returnNumber} was saved, but receiving it failed: ${serverMsg}`, "warning");
        }
      }
      onReturned();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white dark:bg-card rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar border border-gray-200 dark:border-white/10" onClick={e => e.stopPropagation()}>
        <div>
          <h3 className="text-base font-bold text-gray-800 dark:text-white">Return Goods</h3>
          <p className="text-xs text-gray-400 dark:text-slate-500 mt-0.5">{challan.challanNo || challan.challanNumber}</p>
        </div>

        <div className="border border-gray-200 dark:border-white/10 rounded-xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 dark:bg-white/[0.02] text-gray-500 dark:text-slate-400">
              <tr>
                <th className="text-left px-3 py-2">Item</th>
                <th className="text-right px-3 py-2">Dispatched</th>
                <th className="text-right px-3 py-2 w-28">Return Qty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-white/5">
              {items.map(it => (
                <tr key={it.id}>
                  <td className="px-3 py-2 text-gray-700 dark:text-slate-200">{it.productName}</td>
                  <td className="px-3 py-2 text-right text-gray-500 dark:text-slate-400">{it.quantity} {it.unit}</td>
                  <td className="px-3 py-2">
                    <input
                      aria-label={`Return quantity for ${it.productName}`}
                      type="number" min={0} max={it.quantity}
                      value={qtyByItem[it.id] || ""}
                      onChange={e => setQtyByItem(prev => ({ ...prev, [it.id]: e.target.value }))}
                      className="w-full border border-gray-300 dark:border-white/10 bg-white dark:bg-[#13151f] text-gray-800 dark:text-white rounded px-2 py-1 text-right outline-none focus:border-orange-400"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="return-reason" className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1">Reason</label>
            <select id="return-reason" value={reason} onChange={e => setReason(e.target.value)} className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-800 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-[#13151f]">
              {RETURN_REASONS.map(r => <option key={r} value={r} className="dark:bg-card">{r}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="return-condition" className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1">Condition on Receipt</label>
            <select id="return-condition" value={condition} onChange={e => setCondition(e.target.value)} className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-800 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-[#13151f]">
              {RETURN_CONDITIONS.map(c => <option key={c} value={c} className="dark:bg-card">{c}</option>)}
            </select>
          </div>
        </div>
        {reason === "Other" && (
          <div>
            <label htmlFor="return-other-reason" className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1">Note</label>
            <input id="return-other-reason" value={otherReason} onChange={e => setOtherReason(e.target.value)} className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-800 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-[#13151f]" />
          </div>
        )}
        {condition !== "GOOD" && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 rounded-lg px-3 py-2">
            {condition} condition returns are logged for traceability but are NOT added to available warehouse stock.
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-200">Cancel</button>
          <button onClick={submit} disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg disabled:opacity-50 shadow-sm">
            {saving ? "Saving..." : "Record Return"}
          </button>
        </div>
      </div>
    </div>
  );
}
