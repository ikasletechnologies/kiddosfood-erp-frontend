"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, FileText, Loader2, PackageCheck, Printer, Search, X } from "lucide-react";
import toast from "react-hot-toast";
import { franchiseApi, HqReceipt } from "@/lib/api/franchise.api";
import { useSearchTerm } from "@/lib/hooks/useSearch";
import { formatDate, formatDateTime } from "@/lib/utils";

const PAGE_SIZE = 25;
const inr = (n: number) => `₹${(Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
type Copy = "GRN" | "PO";

/**
 * Goods this branch received from HQ, each with a GRN copy and a purchase
 * order copy to print. Nothing is saved here: Confirm Receipt already added
 * the stock and the amount owed.
 */
export default function HqReceipts({ branchId }: { branchId: string }) {
  const [text, setText] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: HqReceipt[]; total: number }>();
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<{ receipt: HqReceipt; copy: Copy }>();
  const search = useSearchTerm(text);

  useEffect(() => {
    let live = true;
    const load = () =>
      franchiseApi
        .getHqReceipts({ franchiseId: branchId, search: search || undefined, page, pageSize: PAGE_SIZE })
        .then((r) => { if (live) { setData(r.data); setFailed(false); } })
        .catch(() => { if (live) setFailed(true); });
    load();
    window.addEventListener("erp:refresh-franchise-orders", load);
    return () => { live = false; window.removeEventListener("erp:refresh-franchise-orders", load); };
  }, [branchId, search, page]);

  const button = "inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/15 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#f58220] hover:text-[#f58220]";
  return (
    <div className="space-y-3.5">
      <div>
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">Goods from Head Office</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Stock and the amount owed were already updated on Confirm Receipt. Do not enter a GRN or PO again for these goods.
        </p>
      </div>
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input
          aria-label="Search HQ receipts"
          placeholder="Search order, challan or product"
          value={text}
          onChange={(e) => { setText(e.target.value); setPage(1); }}
          className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-card text-slate-900 dark:text-white outline-none focus:border-[#f58220]"
        />
      </div>

      {failed ? (
        <p className="text-sm text-rose-600">Could not load the receipts. Refresh and try again.</p>
      ) : !data ? (
        <Loader2 className="h-5 w-5 animate-spin text-[#f58220]" />
      ) : !data.items.length ? (
        <p className="text-sm text-slate-500">No goods received from Head Office yet.</p>
      ) : (
        <>
          <ul className="space-y-2">
            {data.items.map((r) => (
              <li key={r.id} className="bg-white dark:bg-card border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 shadow-sm">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-sm font-bold text-slate-900 dark:text-white break-words">
                    {r.receiptNumber} <span className="ml-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">From HQ</span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{r.items.map((i) => `${i.name} × ${i.quantity}`).join(", ")}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Received {formatDate(r.receivedAt)}{r.invoiceNum && ` · Invoice ${r.invoiceNum}`}
                  </p>
                </div>
                <b className="text-sm text-slate-900 dark:text-white">{inr(r.totalAmount)}</b>
                <div className="flex gap-2">
                  <button type="button" className={button} aria-label={`GRN ${r.receiptNumber}`} onClick={() => setOpen({ receipt: r, copy: "GRN" })}><PackageCheck size={14} /> GRN</button>
                  {r.purchaseOrderNumber && (
                    <button type="button" className={button} aria-label={`PO ${r.purchaseOrderNumber}`} onClick={() => setOpen({ receipt: r, copy: "PO" })}><FileText size={14} /> PO</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {data.total > PAGE_SIZE && (
            <div className="flex items-center justify-between text-xs text-slate-500">
              <button type="button" className={button} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              {page} / {Math.ceil(data.total / PAGE_SIZE)}
              <button type="button" className={button} disabled={page * PAGE_SIZE >= data.total} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </>
      )}
      {open && <HqDocument {...open} onClose={() => setOpen(undefined)} />}
    </div>
  );
}

// Inline styles, so the print frame and the PDF look the same as the screen.
function HqDocument({ receipt: r, copy, onClose }: { receipt: HqReceipt; copy: Copy; onClose: () => void }) {
  const doc = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const grn = copy === "GRN";
  const number = grn ? r.receiptNumber : r.purchaseOrderNumber!;
  const roundOff = Math.round((r.totalAmount - r.subTotal - r.taxAmount - r.deliveryCharges) * 100) / 100;

  function print() {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
    document.body.appendChild(frame);
    const page = frame.contentDocument!;
    page.head.innerHTML = '<style>@page{size:A4 portrait;margin:10mm}body{margin:0}tr{break-inside:avoid}</style>';
    page.title = number;
    page.body.appendChild(page.importNode(doc.current!, true));
    const run = () => { frame.contentWindow!.focus(); frame.contentWindow!.print(); setTimeout(() => frame.remove(), 1000); };
    const logo = page.querySelector("img");
    if (logo && !logo.complete) { logo.onload = run; logo.onerror = run; } else run();
  }

  async function download() {
    setBusy(true);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
      const canvas = await html2canvas(doc.current!, { scale: 2, backgroundColor: "#ffffff", windowWidth: 900 });
      const pdf = new jsPDF({ unit: "mm", format: "a4" });
      const w = pdf.internal.pageSize.getWidth(), h = pdf.internal.pageSize.getHeight(), full = (canvas.height * w) / canvas.width;
      for (let y = 0; y < full; y += h) {
        if (y) pdf.addPage();
        pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, -y, w, full);
      }
      pdf.save(`${number}.pdf`);
    } catch {
      toast.error("Could not create the PDF.");
    } finally {
      setBusy(false);
    }
  }

  const facts: [string, string | null | undefined][] = grn
    ? [["Purchase Order", r.purchaseOrderNumber], ["HQ Challan", r.challanNumber], ["HQ Invoice", r.invoiceNum], ["Dispatched", r.dispatchedAt && formatDate(r.dispatchedAt)], ["Received", formatDateTime(r.receivedAt)], ["Received by", r.receivedBy]]
    : [["Order date", r.orderedAt && formatDate(r.orderedAt)], ["Status", "Received"], ["GRN", r.receiptNumber], ["HQ Invoice", r.invoiceNum]];
  const cell = { padding: "7px 6px", borderBottom: "1px solid #e5e7eb" } as const;
  const num = { ...cell, textAlign: "right" } as const;
  const action = "flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-bold shadow bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-60";
  const party = (label: string, name: string, lines: (string | null | undefined)[]) => (
    <div style={{ flex: "1 1 200px" }}>
      <div style={{ color: "#6b7280", fontSize: "11px" }}>{label}</div>
      <b>{name}</b>
      {lines.filter(Boolean).map((l, i) => <div key={i} style={{ color: "#4b5563" }}>{l}</div>)}
    </div>
  );
  const branch = party(grn ? "Received at" : "Ordered by", r.branch?.name || "—", [
    [r.branch?.address || r.branch?.location, r.branch?.pincode].filter(Boolean).join(" - "),
    r.branch?.contactNum && `Phone: ${r.branch.contactNum}`,
    r.branch?.gstNumber && `GSTIN: ${r.branch.gstNumber}`,
  ]);

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-start justify-center bg-black/70 p-2 sm:p-6 overflow-y-auto" onClick={onClose}>
      <div role="dialog" aria-label={number} className="w-full max-w-[210mm] my-6 space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={print} className={action}><Printer size={15} /> Print</button>
          <button type="button" onClick={download} disabled={busy} className={action}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} PDF</button>
          <button type="button" onClick={onClose} className={action}><X size={15} /> Close</button>
        </div>
        <div className="overflow-x-auto rounded-lg bg-white">
          <div ref={doc} style={{ background: "#fff", color: "#111827", padding: "28px", fontSize: "13px", lineHeight: 1.45, fontFamily: "system-ui, 'Segoe UI', Roboto, Arial, sans-serif" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "16px", marginBottom: "20px" }}>
              <div>
                <div style={{ fontSize: "20px", fontWeight: 700, color: "#F97316" }}>{grn ? "Goods Receipt Note" : "Purchase Order"}</div>
                <b>{number}</b>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${window.location.origin}/logo.png`} alt="" style={{ height: "44px", maxWidth: "150px", objectFit: "contain" }} />
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "16px", marginBottom: "16px" }}>
              {branch}
              {party(grn ? "Supplied by" : "Order to", r.from, [])}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 22px", marginBottom: "16px" }}>
              {facts.filter(([, v]) => v).map(([k, v]) => <span key={k}><span style={{ color: "#6b7280" }}>{k}: </span><b>{v}</b></span>)}
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "#fff7ed", textAlign: "left" }}>
                  <th style={cell}>#</th><th style={cell}>Product</th><th style={num}>{grn ? "Received" : "Qty"}</th><th style={num}>Rate</th><th style={num}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {r.items.map((i, n) => (
                  <tr key={n}>
                    <td style={cell}>{n + 1}</td>
                    <td style={cell}>{i.name}{i.sku && <div style={{ color: "#6b7280", fontSize: "11px" }}>{i.sku}</div>}</td>
                    <td style={num}>{i.quantity} {i.unit}</td><td style={num}>{inr(i.rate)}</td><td style={num}>{inr(i.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table style={{ marginLeft: "auto", marginTop: "12px" }}>
              <tbody>
                {([["Subtotal", r.subTotal], ["GST", r.taxAmount], ["Delivery", r.deliveryCharges], ["Round off", roundOff]] as [string, number][])
                  .filter(([k, v]) => k === "Subtotal" || v)
                  .map(([k, v]) => <tr key={k}><td style={{ padding: "2px 20px 2px 0", color: "#6b7280" }}>{k}</td><td style={{ textAlign: "right" }}>{inr(v)}</td></tr>)}
                <tr style={{ fontWeight: 700, fontSize: "15px" }}><td style={{ paddingRight: "20px" }}>Total</td><td style={{ textAlign: "right" }}>{inr(r.totalAmount)}</td></tr>
              </tbody>
            </table>
            {grn && (
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: "56px", color: "#6b7280" }}>
                <span>Checked by</span><span>Received by</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
