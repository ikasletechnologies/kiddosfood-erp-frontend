"use client";
import { purchaseReturnTotals } from "@/lib/purchase-return-totals";

import { useState, useEffect } from "react";
import {
  X,
  Plus as PlusIcon,
  Search as SearchIcon,
  CheckCircle2 as CheckCircle2Icon,
  XCircle as XCircleIcon,
  Clock as ClockIcon,
  CheckCircle as CheckCircleIcon,
  Loader2 as Loader2Icon,
  Eye as EyeIcon,
  RefreshCw,
  RotateCcw
} from "lucide-react";
import api from "@/lib/api/base";
import { clsx } from "clsx";
import PurchaseReturnDetailsModal from "./PurchaseReturnDetailsModal";
import NewPurchaseReturnModal from "./NewPurchaseReturnModal";
import { useToast } from "@/context/ToastContext";
import { formatDate } from "@/lib/utils";
import { useLatestRequest, useSearchTerm } from "@/lib/hooks/useSearch";
import { matchesSearch } from "@/lib/search";
import { isOpenReturnStatus, RETURN_STATUS_STYLE, returnStatusLabel } from "@/lib/purchase-return-status";
import type { ReturnUpdate } from "./PurchaseReturnDetailsModal";

const STATUS_STYLES: Record<string, { label: string; color: string; bg: string; border: string }> = Object.fromEntries(
  Object.entries(RETURN_STATUS_STYLE).map(([k, v]) => [k, { label: returnStatusLabel(k), ...v }])
);
STATUS_STYLES.REJECTED = { label: "Rejected", color: "text-rose-600 dark:text-rose-400", bg: "bg-rose-50 dark:bg-rose-950/30", border: "border-rose-200 dark:border-rose-900/40" };

// Chip filters: "" = everything in the current view.
const OPEN_FILTERS = [
  { label: "All open", value: "" },
  { label: "Pending", value: "PENDING" },
  { label: "Approved", value: "APPROVED" },
  { label: "Returned", value: "RETURNED_TO_VENDOR" },
  { label: "Credit pending", value: "CREDIT_PENDING" },
  { label: "Replacement pending", value: "REPLACEMENT_PENDING" },
];
const HISTORY_FILTERS = [
  { label: "All", value: "" },
  { label: "Completed", value: "COMPLETED" },
  { label: "Cancelled", value: "CANCELLED" },
];

export default function PurchaseReturnsClient() {
  const [returns, setReturns] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  // Debounced (300 ms) + trimmed term actually sent to the API.
  const searchTerm = useSearchTerm(search);
  const beginLoad = useLatestRequest();
  const [statusFilter, setStatusFilter] = useState("");
  const [view, setView] = useState<"RETURNS" | "HISTORY">("RETURNS");
  const [historyFrom, setHistoryFrom] = useState("");
  const [historyTo, setHistoryTo] = useState("");
  const [showNewForm, setShowNewForm] = useState(false);

  // Details view
  const [selectedReturn, setSelectedReturn] = useState<any | null>(null);

  const { showToast } = useToast();

  async function loadData() {
    // Ignore responses of older requests (stale results must not win).
    const req = beginLoad();
    setLoading(true);
    try {
      const [rRes, vRes] = await Promise.all([
        api.get("/api/purchase/returns", { params: { search: searchTerm || undefined, status: statusFilter } }),
        api.get("/api/vendors")
      ]);
      if (!req.isLatest()) return;
      // Every return is its own record (the server creates exactly one per
      // GRN). Do not merge returns that happen to have the same items and
      // quantities: Day 1 and Day 2 rejections are separate history.
      const rawReturns: any[] = rRes.data || [];
      setReturns(Array.from(new Map(rawReturns.map(r => [r.id, r])).values()));
      setVendors(vRes.data || []);
    } catch (e) {
      console.error(e);
      showToast("Failed to load purchase returns", "error");
    }
    if (req.isLatest()) setLoading(false);
  }

  useEffect(() => { loadData(); }, [searchTerm, statusFilter]);

  async function updateStatus(id: string, status: string, extra?: ReturnUpdate) {
    try {
      const res = await api.patch(`/api/purchase/returns/${id}`, { status, ...(extra || {}) });
      showToast(`Return marked as ${returnStatusLabel(status)}`, "success");
      // Keep the details open on the next step of a GRN rejection return.
      if (selectedReturn?.id === id) {
        if (res.data && res.data.returnSource === "GRN_REJECTION" && isOpenReturnStatus(res.data.status)) setSelectedReturn(res.data);
        else setSelectedReturn(null);
      }
      loadData();
    } catch (e: any) {
      showToast(e.response?.data?.error || "Failed to update status", "error");
    }
  }

  // Deep link from a Purchase Order / GRN: /purchases/returns?returnId=...
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("returnId");
    if (!id) return;
    api.get("/api/purchase/returns", { params: { id } })
      .then(res => {
        const found = (res.data || [])[0];
        if (found) {
          setView(isOpenReturnStatus(found.status) ? "RETURNS" : "HISTORY");
          setSelectedReturn(found);
        }
      })
      .catch(() => {});
  }, []);

  const filteredReturns = returns.filter(r => {
    const matchSearch = matchesSearch(search, r.returnNumber, r.vendor?.name, r.procurementOrder?.poNumber, r.reason);
    const matchStatus = !statusFilter || r.status === statusFilter;
    const matchView = view === "RETURNS" ? isOpenReturnStatus(r.status) : !isOpenReturnStatus(r.status);
    const createdDate = (r.updatedAt || r.createdAt) ? new Date(r.updatedAt || r.createdAt) : null;
    const matchFrom = view !== "HISTORY" || !historyFrom || (createdDate && createdDate >= new Date(`${historyFrom}T00:00:00`));
    const matchTo = view !== "HISTORY" || !historyTo || (createdDate && createdDate <= new Date(`${historyTo}T23:59:59.999`));
    return matchSearch && matchStatus && matchView && matchFrom && matchTo;
  });

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-background text-gray-800 dark:text-foreground">
      {/* ── Page Header Toolbar ── */}
      <div className="bg-white dark:bg-card border-b border-gray-200 dark:border-white/5 px-6 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-base font-semibold text-gray-800 dark:text-white">Purchase Returns</h1>
          <p className="text-xs text-gray-500 dark:text-slate-400">Manage pending product returns and submitted return history</p>
        </div>
        <button
          onClick={() => setShowNewForm(true)}
          className="flex items-center gap-1.5 bg-[#f58220] hover:bg-[#e8740e] text-white px-4 py-2 rounded-lg text-sm font-bold shadow-sm transition-all cursor-pointer"
        >
          <PlusIcon className="h-4 w-4" /> New Purchase Return
        </button>
      </div>

      <div className="px-4 sm:px-6 pt-3 bg-white dark:bg-card border-b border-gray-200 dark:border-white/5">
        <div className="flex items-center gap-6 w-full">
          <button type="button" onClick={() => { setView("RETURNS"); setStatusFilter(""); }} className={clsx("pb-2.5 text-xs font-semibold border-b-2 transition-colors", view === "RETURNS" ? "border-[#f58220] text-[#f58220]" : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-white")}>Product Returns</button>
          <button type="button" onClick={() => { setView("HISTORY"); setStatusFilter(""); }} className={clsx("pb-2.5 text-xs font-semibold border-b-2 transition-colors", view === "HISTORY" ? "border-[#f58220] text-[#f58220]" : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-white")}>Return History</button>
        </div>
      </div>

      <div className="w-full min-w-0 px-4 sm:px-6 py-4 sm:py-5 space-y-4">
        {/* ── KPI Cards ── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 w-full">
          {[
            { label: "All Returns", status: "", dot: "bg-gray-400", color: "text-gray-900 dark:text-white" },
            { label: "Open (in progress)", status: "OPEN", dot: "bg-amber-500", color: "text-amber-700 dark:text-amber-400" },
            { label: "Completed", status: "COMPLETED", dot: "bg-emerald-500", color: "text-emerald-700 dark:text-emerald-400" },
            { label: "Cancelled", status: "CANCELLED", dot: "bg-rose-500", color: "text-rose-700 dark:text-rose-400" },
          ].map(s => {
            const count = s.status === "" ? returns.length : s.status === "OPEN" ? returns.filter(r => isOpenReturnStatus(r.status)).length : returns.filter(r => r.status === s.status).length;
            const isActive = s.status === "OPEN" ? (view === "RETURNS" && statusFilter === "") : statusFilter === s.status;
            return (
              <div
                key={s.label}
                onClick={() => { if (s.status === "OPEN") { setStatusFilter(""); setView("RETURNS"); return; } setStatusFilter(s.status); if (s.status === "COMPLETED" || s.status === "CANCELLED") setView("HISTORY"); }}
                className={clsx(
                  "bg-white dark:bg-card rounded-lg border px-4 py-3 flex items-center gap-3 shadow-sm cursor-pointer transition-colors",
                  isActive
                    ? "border-[#f58220] ring-1 ring-[#f58220]/20"
                    : "border-gray-200 dark:border-white/5 hover:border-gray-300 dark:hover:border-white/10"
                )}
              >
                <div className={clsx("w-2.5 h-2.5 rounded-full shrink-0", s.dot)} />
                <div>
                  <p className="text-xs text-gray-500 dark:text-slate-400 font-medium">{s.label}</p>
                  <p className={clsx("text-lg font-bold mt-0.5", s.color)}>{count}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Search & Filter Controls ── */}
        {view === "HISTORY" && (
          <div className="bg-white dark:bg-card border border-gray-200 dark:border-white/10 rounded-xl p-4 flex flex-wrap items-end justify-end gap-3 shadow-sm w-full">
            <div><label className="block text-[10px] font-semibold text-gray-500 dark:text-slate-400 mb-1">From date</label><input type="date" value={historyFrom} onChange={(e) => setHistoryFrom(e.target.value)} className="h-9 px-3 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#13151f] text-xs outline-none focus:border-[#f58220]" /></div>
            <div><label className="block text-[10px] font-semibold text-gray-500 dark:text-slate-400 mb-1">To date</label><input type="date" value={historyTo} onChange={(e) => setHistoryTo(e.target.value)} className="h-9 px-3 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#13151f] text-xs outline-none focus:border-[#f58220]" /></div>
            {(historyFrom || historyTo) && <button type="button" onClick={() => { setHistoryFrom(""); setHistoryTo(""); }} className="h-9 px-3 text-xs font-semibold text-[#f58220] hover:bg-orange-50 dark:hover:bg-orange-500/10 rounded-lg">Clear dates</button>}
            <div className="ml-auto text-xs text-gray-500 dark:text-slate-400"><span className="font-bold text-gray-800 dark:text-white">{filteredReturns.length}</span> history records</div>
          </div>
        )}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-end gap-3 w-full">
          <div className="relative w-full sm:w-[320px] sm:flex-none lg:w-[360px]">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input aria-label="Search return # or vendor"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search return # or vendor..."
              className="w-full pl-9 pr-8 py-2 border border-gray-200 dark:border-white/10 rounded-lg text-sm outline-none focus:border-[#f58220] bg-white dark:bg-card text-gray-800 dark:text-white placeholder:text-gray-400 dark:placeholder:text-slate-500"
            />
            {search && (
              <X
                size={14}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                onClick={() => setSearch("")}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center bg-white dark:bg-card border border-gray-200 dark:border-white/10 rounded-lg p-1 text-xs gap-1">
            {(view === "RETURNS" ? OPEN_FILTERS : HISTORY_FILTERS).map(st => (
              <button
                key={st.label}
                onClick={() => setStatusFilter(st.value)}
                className={clsx(
                  "px-3 py-1 rounded font-semibold transition-colors cursor-pointer",
                  statusFilter === st.value
                    ? "bg-[#f58220] text-white"
                    : "text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-white/5"
                )}
              >
                {st.label}
              </button>
            ))}
          </div>

          <button
            onClick={loadData}
            className="p-2 border border-gray-200 dark:border-white/10 bg-white dark:bg-card rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-white transition-colors cursor-pointer self-end sm:self-auto"
            title="Refresh"
          >
            <RefreshCw className={clsx("h-4 w-4", loading && "animate-spin")} />
          </button>
        </div>

        {/* ── Table ── */}
        {loading ? (
          <div className="p-12 text-center text-sm text-gray-400 dark:text-slate-500 flex flex-col items-center gap-2">
            <Loader2Icon className="animate-spin text-[#f58220] h-6 w-6" />
            <span>Loading returns...</span>
          </div>
        ) : filteredReturns.length === 0 ? (
          <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 p-12 text-center shadow-sm">
            <RotateCcw className="h-10 w-10 text-gray-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="text-sm font-semibold text-gray-600 dark:text-slate-300 mb-1">{view === "HISTORY" ? "No Return History Found" : "No Open Purchase Returns"}</p>
            <p className="text-xs text-gray-400 dark:text-slate-500 mb-4">Process vendor returns or GRN rejections.</p>
            <button
              onClick={() => setShowNewForm(true)}
              className="inline-flex items-center gap-1.5 bg-[#f58220] hover:bg-[#e8740e] text-white px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer"
            >
              <PlusIcon className="h-4 w-4" /> New Purchase Return
            </button>
          </div>
        ) : (
          <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 overflow-hidden shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-white/5 bg-gray-50/50 dark:bg-white/[0.02] text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Return #</th>
                  <th className="px-4 py-3">Vendor</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                {filteredReturns.map(r => {
                  const style = STATUS_STYLES[r.status] || {
                    label: r.status,
                    color: "text-gray-600 dark:text-slate-400",
                    bg: "bg-gray-50 dark:bg-white/5",
                    border: "border-gray-200 dark:border-white/10"
                  };

                  return (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedReturn(r)}
                      className="hover:bg-gray-50/50 dark:hover:bg-white/[0.02] cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3 text-xs font-bold text-gray-800 dark:text-white">
                        {r.returnNumber}
                      </td>
                      <td className="px-4 py-3 text-sm font-medium text-gray-800 dark:text-slate-200">
                        {r.vendor?.name || "—"}
                      </td>
                      <td className="px-4 py-3">
                        {r.returnSource === "GRN_REJECTION" ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold border bg-purple-50 dark:bg-purple-950/30 text-purple-600 dark:text-purple-400 border-purple-200 dark:border-purple-900/40">
                            GRN REJECTION
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold border bg-gray-50 dark:bg-white/5 text-gray-600 dark:text-slate-400 border-gray-200 dark:border-white/10">
                            NORMAL RETURN
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-gray-800 dark:text-white">
                        ₹ {purchaseReturnTotals(r).credit.toLocaleString("en-IN")}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500 dark:text-slate-400">
                        {formatDate(view === "HISTORY" ? (r.updatedAt || r.createdAt) : r.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={clsx("inline-block px-2 py-0.5 rounded text-[11px] font-semibold border", style.color, style.bg, style.border)}>
                          {style.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={(e) => { e.stopPropagation(); setSelectedReturn(r); }}
                          className="px-2.5 py-1 bg-gray-100 dark:bg-white/5 text-gray-700 dark:text-slate-300 border border-gray-200 dark:border-white/10 rounded text-xs font-bold hover:bg-gray-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showNewForm && (
        <NewPurchaseReturnModal
          vendors={vendors}
          onClose={() => setShowNewForm(false)}
          onSuccess={() => {
            setShowNewForm(false);
            loadData();
          }}
        />
      )}

      {selectedReturn && (
        <PurchaseReturnDetailsModal
          data={selectedReturn}
          onClose={() => setSelectedReturn(null)}
          onUpdateStatus={updateStatus}
        />
      )}
    </div>
  );
}

