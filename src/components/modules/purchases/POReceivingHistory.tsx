"use client";

import { useEffect, useState } from "react";
import { clsx } from "clsx";
import { Loader2, PackageCheck, RotateCcw } from "lucide-react";
import { grnApi } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { formatQty } from "@/lib/search";
import { RETURN_STATUS_STYLE, returnStatusLabel } from "@/lib/purchase-return-status";

/**
 * Purchase Order details: delivery reconciliation per PO line, every GRN
 * (one per physical delivery) and every PO Return, with links to both.
 * Data: GET /api/purchase-orders/:poId/summary.
 */
export default function POReceivingHistory({ poId, refreshKey }: { poId: string; refreshKey?: unknown }) {
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    setLoading(true);
    setError(null);
    grnApi.getPOSummary(poId)
      .then(res => { if (!stale) setSummary(res.data); })
      .catch((e: any) => { if (!stale) setError(e?.response?.data?.error || "Could not load receiving history."); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [poId, refreshKey]);

  if (loading) {
    return <div className="flex items-center gap-2 text-xs text-slate-500 p-6"><Loader2 size={14} className="animate-spin text-[#f58220]" /> Loading receiving history…</div>;
  }
  if (error) return <p role="alert" className="text-xs text-rose-600 p-6">{error}</p>;
  if (!summary) return null;

  const lines: any[] = summary.lines || [];
  const grns: any[] = summary.grns || [];
  const returns: any[] = summary.returns || [];
  const lineName = (poItemId: string | null | undefined, fallback?: string) =>
    lines.find(l => l.poItemId === poItemId)?.itemName || fallback || "—";
  const anyReplacement = lines.some(l => (l.replacementDueQty || 0) > 0);
  const th = "px-3 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400 whitespace-nowrap";
  const td = "px-3 py-2 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap";

  return (
    <div className="p-6 sm:p-8 border-b border-slate-200 dark:border-white/5 space-y-6">
      {/* ── Quantity reconciliation ── */}
      <section aria-labelledby="po-qty-summary">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 id="po-qty-summary" className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
            <PackageCheck size={13} className="text-[#f58220]" /> Delivery reconciliation
          </h3>
          <span className="text-[11px] text-slate-500">
            Receiving: <span className="font-bold text-slate-800 dark:text-white">{(summary.receiptStatus || "").replace(/_/g, " ")}</span>
            {summary.totals?.returnPendingQty > 0 && <> · Returns open: <span className="font-bold text-amber-600">{formatQty(summary.totals.returnPendingQty)}</span></>}
          </span>
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/5">
          <table className="w-full text-left min-w-[760px]">
            <thead className="bg-slate-50 dark:bg-white/[0.02]">
              <tr>
                <th className={th}>Product</th>
                <th className={clsx(th, "text-right")}>Ordered</th>
                <th className={clsx(th, "text-right")}>Delivered</th>
                <th className={clsx(th, "text-right")}>Accepted</th>
                <th className={clsx(th, "text-right")}>Rejected</th>
                <th className={clsx(th, "text-right")}>Remaining</th>
                <th className={clsx(th, "text-right")}>Return pending</th>
                <th className={clsx(th, "text-right")}>Return done</th>
                {anyReplacement && <th className={clsx(th, "text-right")}>Replacement owed</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {lines.map(l => (
                <tr key={l.poItemId}>
                  <td className={clsx(td, "font-semibold text-slate-900 dark:text-white")}>{l.itemName} <span className="text-[10px] text-slate-400">{l.unit}</span></td>
                  <td className={clsx(td, "text-right font-mono")}>{formatQty(l.orderedQty)}</td>
                  <td className={clsx(td, "text-right font-mono")}>{formatQty(l.deliveredQty)}</td>
                  <td className={clsx(td, "text-right font-mono text-emerald-600")}>{formatQty(l.acceptedQty)}</td>
                  <td className={clsx(td, "text-right font-mono text-rose-600")}>{formatQty(l.rejectedQty)}</td>
                  <td className={clsx(td, "text-right font-mono font-bold", l.pendingQty > 0 ? "text-amber-600" : "text-slate-400")}>{formatQty(l.pendingQty)}</td>
                  <td className={clsx(td, "text-right font-mono")}>{formatQty(l.returnPendingQty)}</td>
                  <td className={clsx(td, "text-right font-mono")}>{formatQty(l.returnCompletedQty)}</td>
                  {anyReplacement && <td className={clsx(td, "text-right font-mono text-fuchsia-600")}>{formatQty(l.replacementPendingQty)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[10px] text-slate-400 mt-1.5">Rejected quantity counts as delivered and is resolved through the linked PO Return; it does not reopen the remaining quantity.</p>
      </section>

      {/* ── GRN history ── */}
      <section aria-labelledby="po-grn-history">
        <h3 id="po-grn-history" className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">GRN history ({grns.length})</h3>
        {grns.length === 0 ? (
          <p className="text-xs text-slate-500 italic">No goods received yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/5">
            <table className="w-full text-left min-w-[980px]">
              <thead className="bg-slate-50 dark:bg-white/[0.02]">
                <tr>
                  <th className={th}>GRN</th>
                  <th className={th}>Date</th>
                  <th className={th}>Product</th>
                  <th className={clsx(th, "text-right")}>Delivered</th>
                  <th className={clsx(th, "text-right")}>Accepted</th>
                  <th className={clsx(th, "text-right")}>Rejected</th>
                  <th className={th}>Rejection reason</th>
                  <th className={th}>Warehouse</th>
                  <th className={th}>Stock lot</th>
                  <th className={th}>By</th>
                  <th className={th}>Status</th>
                  <th className={th}>PO Return</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {grns.flatMap(g => (g.items || []).map((it: any, i: number) => (
                  <tr key={it.id} className={i === 0 ? "border-t-2 border-slate-200 dark:border-white/10" : undefined}>
                    <td className={td}>
                      {i === 0 && (
                        <a href={`/purchases/grn?grnId=${g.id}`} className="font-mono font-bold text-blue-600 dark:text-blue-400 hover:underline">{g.grnNumber || g.id.slice(0, 8)}</a>
                      )}
                      {it.receiptType === "REPLACEMENT" && <span className="ml-1 rounded px-1 text-[9px] font-bold bg-violet-100 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">Replacement</span>}
                      {i === 0 && g.vendorReference && <span className="block text-[10px] text-slate-400">Ref {g.vendorReference}</span>}
                    </td>
                    <td className={td}>{i === 0 ? formatDate(g.receivedAt || g.createdAt) : ""}</td>
                    <td className={clsx(td, "font-semibold")}>{it.poItem?.itemName || it.inventoryItem?.name || lineName(it.poItemId)}</td>
                    <td className={clsx(td, "text-right font-mono")}>{formatQty(it.receivedQty)}</td>
                    <td className={clsx(td, "text-right font-mono text-emerald-600")}>{formatQty(it.acceptedQty)}</td>
                    <td className={clsx(td, "text-right font-mono text-rose-600")}>{formatQty(it.rejectedQty)}</td>
                    <td className={clsx(td, "max-w-[180px] truncate")} title={it.rejectionReason || ""}>{it.rejectionReason || "—"}</td>
                    <td className={td}>{it.warehouse?.name || "—"}</td>
                    <td className={clsx(td, "font-mono text-[11px]")}>{it.inventoryBatch?.lotNumber || it.inventoryBatch?.batchNumber || "—"}</td>
                    <td className={td}>{i === 0 ? (g.createdByName || g.receivedBy || "—") : ""}</td>
                    <td className={td}>{i === 0 ? (g.displayStatus === "POSTED" ? "Posted" : g.displayStatus === "REJECTED" ? "Fully rejected" : g.displayStatus === "DRAFT" ? "Draft" : "Cancelled") : ""}</td>
                    <td className={td}>
                      {i === 0 && g.purchaseReturn ? (
                        <a href={`/purchases/returns?returnId=${g.purchaseReturn.id}`} className="font-mono text-blue-600 dark:text-blue-400 hover:underline">{g.purchaseReturn.returnNumber}</a>
                      ) : i === 0 ? "—" : ""}
                    </td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── PO Return history ── */}
      <section aria-labelledby="po-return-history">
        <h3 id="po-return-history" className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-1.5">
          <RotateCcw size={12} className="text-[#f58220]" /> PO Return history ({returns.length})
        </h3>
        {returns.length === 0 ? (
          <p className="text-xs text-slate-500 italic">No returns for this Purchase Order.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/5">
            <table className="w-full text-left min-w-[980px]">
              <thead className="bg-slate-50 dark:bg-white/[0.02]">
                <tr>
                  <th className={th}>Return</th>
                  <th className={th}>Linked GRN</th>
                  <th className={th}>Product</th>
                  <th className={clsx(th, "text-right")}>Rejected qty</th>
                  <th className={th}>Reason</th>
                  <th className={th}>Status</th>
                  <th className={th}>Dispatched</th>
                  <th className={th}>Vendor ack.</th>
                  <th className={th}>Credit note</th>
                  <th className={th}>Replacement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {returns.flatMap(r => (r.items || []).map((it: any, i: number) => {
                  const style = RETURN_STATUS_STYLE[r.status] || RETURN_STATUS_STYLE.CANCELLED;
                  const credit = r.resolution === "CREDIT" ? (r.status === "COMPLETED" ? `Received${r.creditNoteRef ? ` (${r.creditNoteRef})` : ""}` : "Pending") : "—";
                  const replacement = r.resolution === "REPLACEMENT" ? `${formatQty(it.replacementReceivedQty || 0)} / ${formatQty(it.quantity)} received` : "—";
                  return (
                    <tr key={it.id} className={i === 0 ? "border-t-2 border-slate-200 dark:border-white/10" : undefined}>
                      <td className={td}>
                        {i === 0 && <a href={`/purchases/returns?returnId=${r.id}`} className="font-mono font-bold text-blue-600 dark:text-blue-400 hover:underline">{r.returnNumber}</a>}
                        {i === 0 && r.returnSource !== "GRN_REJECTION" && <span className="block text-[10px] text-slate-400">Manual return</span>}
                      </td>
                      <td className={td}>
                        {i === 0 && r.goodsReceipt ? <a href={`/purchases/grn?grnId=${r.goodsReceipt.id}`} className="font-mono text-blue-600 dark:text-blue-400 hover:underline">{r.goodsReceipt.grnNumber}</a> : i === 0 ? "—" : ""}
                      </td>
                      <td className={clsx(td, "font-semibold")}>{it.itemName || lineName(it.poItemId)}</td>
                      <td className={clsx(td, "text-right font-mono text-rose-600")}>{formatQty(it.quantity)} {it.unit}</td>
                      <td className={clsx(td, "max-w-[180px] truncate")} title={it.reason || r.reason}>{it.reason || (r.reason === "PENDING_RETURN_REASON" ? "—" : r.reason)}</td>
                      <td className={td}>
                        {i === 0 && <span className={clsx("inline-flex rounded px-2 py-0.5 text-[10px] font-bold border", style.color, style.bg, style.border)}>{returnStatusLabel(r.status)}</span>}
                      </td>
                      <td className={td}>{i === 0 ? (r.dispatchedAt ? `${formatDate(r.dispatchedAt)}${r.dispatchReference ? ` · ${r.dispatchReference}` : ""}` : "—") : ""}</td>
                      <td className={td}>{i === 0 ? (r.vendorAcknowledgedAt ? formatDate(r.vendorAcknowledgedAt) : "—") : ""}</td>
                      <td className={td}>{i === 0 ? credit : ""}</td>
                      <td className={td}>{replacement}</td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
