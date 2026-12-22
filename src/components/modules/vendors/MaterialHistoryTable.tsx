import { useState } from "react";
import { formatDate } from "@/lib/utils";

const SHOWN = 3; // a regular material can have dozens of deliveries

/** One material: its combined totals, and the PO / GRN behind each delivery, newest first. */
function MaterialRow({ m }: { m: any }) {
  const [showAll, setShowAll] = useState(false);
  const unitStr = m.material?.unit || "g";
  const qty = m.totalQuantity !== undefined ? m.totalQuantity : (m.quantity || 0);
  const price = Number(m.price || m.material?.costPrice || 0);
  const totalAmt = Number(m.totalAmount !== undefined ? m.totalAmount : (qty * price));
  const supplies: any[] = m.supplies || [];
  const shown = showAll ? supplies : supplies.slice(0, SHOWN);

  // Both columns print one line per delivery, so a PO always sits beside its GRN.
  const numbers = (key: "poNumber" | "grnNumber") => shown.length === 0 ? "—"
    : shown.map(s => <div key={s.grnId} className="leading-5 whitespace-nowrap">{s[key] || "—"}</div>);

  return (
    <tr className="align-top hover:bg-slate-50 dark:hover:bg-white/[0.02]">
      <td className="px-4 py-3 font-bold text-slate-800 dark:text-white">{m.material?.name || "—"}</td>
      <td className="px-4 py-3 font-mono text-slate-500">{m.material?.sku || "—"}</td>
      <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
        {numbers("poNumber")}
        {supplies.length > SHOWN && (
          <button onClick={() => setShowAll(v => !v)} className="mt-1 font-sans font-semibold text-orange-600 hover:underline">
            {showAll ? "Show less" : `+${supplies.length - SHOWN} more`}
          </button>
        )}
      </td>
      <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">{numbers("grnNumber")}</td>
      <td className="px-4 py-3 text-slate-500 font-medium">{unitStr}</td>
      <td className="px-4 py-3 font-semibold font-mono text-slate-700 dark:text-slate-300 text-right">
        {qty} {unitStr}
      </td>
      <td className="px-4 py-3 font-semibold font-mono text-slate-800 dark:text-white text-right">
        ₹ {price.toLocaleString()}
      </td>
      <td className="px-4 py-3 font-bold font-mono text-slate-900 dark:text-white text-right">
        ₹ {totalAmt.toLocaleString()}
      </td>
      <td className="px-4 py-3 text-slate-400 text-right">{formatDate(m.lastUpdated)}</td>
    </tr>
  );
}

export default function MaterialHistoryTable({ materials }: { materials?: any[] }) {
  return (
    <table className="w-full text-left border-collapse min-w-[950px]">
      <thead>
        <tr className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/5 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
          <th className="px-4 py-3">Material Name</th>
          <th className="px-4 py-3">SKU / Code</th>
          <th className="px-4 py-3">PO Number</th>
          <th className="px-4 py-3">GRN Number</th>
          <th className="px-4 py-3">Unit</th>
          <th className="px-4 py-3 text-right">Supplied Qty</th>
          <th className="px-4 py-3 text-right">Vendor Price</th>
          <th className="px-4 py-3 text-right">Total Amount</th>
          <th className="px-4 py-3 text-right">Last Supplied</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
        {materials?.length === 0 ? (
          <tr>
            <td colSpan={9} className="text-center py-12 text-slate-400 font-medium">
              No raw materials linked to this vendor yet.
            </td>
          </tr>
        ) : (
          materials?.map((m: any) => <MaterialRow key={m.id || m.materialId} m={m} />)
        )}
      </tbody>
    </table>
  );
}
