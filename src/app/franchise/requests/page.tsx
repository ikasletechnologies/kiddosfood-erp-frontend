"use client";

import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Send, Clock, CheckCircle2, XCircle, Package, Plus,
  X, RefreshCw, Building2, Trash2, PackageCheck, Search,
  Filter, AlertCircle, MessageSquare, ArrowRight, ShieldCheck,
  Truck, History, AlertTriangle, FileText, Check, ChevronRight,
  CheckCircle, ArrowUpRight, Calendar, UserCheck
} from "lucide-react";
import { clsx } from "clsx";
import {
  franchiseProductRequestsApi,
  franchiseApi,
  productsFullApi,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { toast } from "react-hot-toast";
import { formatDate, formatDateTime } from "@/lib/utils";

type ReqStatus =
  | "PENDING"
  | "APPROVED"
  | "PROCESSING"
  | "DISPATCHED"
  | "DELIVERED"
  | "REJECTED"
  | "CANCELLED";

const STATUS_CONFIG: Record<
  ReqStatus,
  { label: string; badge: string; text: string; dot: string; edge: string }
> = {
  PENDING: {
    label: "Pending",
    badge: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 border-amber-200 dark:border-amber-700/50",
    text: "text-amber-600 dark:text-amber-400",
    dot: "bg-amber-500",
    edge: "border-l-amber-500",
  },
  APPROVED: {
    label: "Approved",
    badge: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300 border-blue-200 dark:border-blue-700/50",
    text: "text-blue-600 dark:text-blue-400",
    dot: "bg-blue-500",
    edge: "border-l-blue-500",
  },
  PROCESSING: {
    label: "Processing",
    badge: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300 border-purple-200 dark:border-purple-700/50",
    text: "text-purple-600 dark:text-purple-400",
    dot: "bg-purple-500",
    edge: "border-l-purple-500",
  },
  DISPATCHED: {
    label: "Dispatched",
    badge: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300 border-indigo-200 dark:border-indigo-700/50",
    text: "text-indigo-600 dark:text-indigo-400",
    dot: "bg-indigo-500",
    edge: "border-l-indigo-500",
  },
  DELIVERED: {
    label: "Delivered",
    badge: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/50",
    text: "text-emerald-600 dark:text-emerald-400",
    dot: "bg-emerald-500",
    edge: "border-l-emerald-500",
  },
  REJECTED: {
    label: "Rejected",
    badge: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300 border-red-200 dark:border-red-700/50",
    text: "text-red-600 dark:text-red-400",
    dot: "bg-red-500",
    edge: "border-l-red-500",
  },
  CANCELLED: {
    label: "Cancelled",
    badge: "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300 border-gray-200 dark:border-gray-700",
    text: "text-gray-500 dark:text-gray-400",
    dot: "bg-gray-400",
    edge: "border-l-gray-400",
  },
};

// Pending first: it is the tab the page opens on.
const TABS = ["PENDING", "APPROVED", "PROCESSING", "DISPATCHED", "DELIVERED", "REJECTED", "CANCELLED", "ALL"] as const;

interface ProductItem {
  productId: string;
  productName: string;
  unit: string;
  requestedQuantity: number;
  approvedQuantity?: number;
  dispatchedQuantity?: number;
  receivedQuantity?: number;
  damagedQuantity?: number;
  missingQuantity?: number;
  itemStatus?: string;
  adminNote?: string;
}

function FranchiseRequestsContent() {
  const { user, loading: authLoading } = useAuth();
  const searchParams = useSearchParams();
  const highlightedId = searchParams.get("id");

  const rawRole = (user?.role as any)?.name ?? user?.role ?? "";
  const role = typeof rawRole === "string" ? rawRole.toUpperCase() : "";
  const isAdmin = role === "SUPER_ADMIN";
  const isFranchiseAdmin = role === "FRANCHISE_ADMIN";

  const [requests, setRequests] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [franchises, setFranchises] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filter States
  const [statusFilter, setStatusFilter] = useState<"ALL" | ReqStatus>("PENDING");
  const [franchiseFilter, setFranchiseFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Modal Controllers
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [approveModal, setApproveModal] = useState<{ id: string; items: ProductItem[]; note: string } | null>(null);
  const [rejectModal, setRejectModal] = useState<{ id: string; reason: string } | null>(null);
  const [cancelModal, setCancelModal] = useState<{ id: string; reason: string } | null>(null);
  const [historyModal, setHistoryModal] = useState<{ request: any } | null>(null);

  const [saving, setSaving] = useState(false);

  // New Request Form State
  const [requestNotes, setRequestNotes] = useState("");
  const [items, setItems] = useState<ProductItem[]>([
    { productId: "", productName: "", requestedQuantity: 1, unit: "kg" },
  ]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const promises: Promise<any>[] = [
        franchiseProductRequestsApi.getAll(),
        // What HQ supplies, not only what the branch already stocks.
        productsFullApi.getAll({ stockSource: "HQ" }),
      ];
      if (isAdmin) {
        promises.push(franchiseApi.getAll());
      }

      const results = await Promise.all(promises);
      const rRes = results[0];
      const pRes = results[1];
      const fRes = results[2];

      const rawRequests = Array.isArray(rRes?.data) ? rRes.data : [];

      // Security scoping: Franchise Admin only sees own branch requests
      const filteredRequests = isFranchiseAdmin && user?.franchiseId
        ? rawRequests.filter((r: any) => r.franchiseId === user.franchiseId || r.franchise?.id === user.franchiseId)
        : rawRequests;

      setRequests(filteredRequests);
      setProducts(Array.isArray(pRes?.data) ? pRes.data : []);
      if (fRes?.data) {
        setFranchises(Array.isArray(fRes.data) ? fRes.data : fRes.data.franchises || []);
      }
    } catch (e: any) {
      console.error("Failed to load requests:", e);
      toast.error(e?.response?.data?.error ?? "Failed to load product requests");
    } finally {
      setLoading(false);
    }
  }, [isAdmin, isFranchiseAdmin, user?.franchiseId]);

  useEffect(() => {
    if (!authLoading) {
      fetchAll();
    }
  }, [authLoading, fetchAll]);

  const queryProductId = searchParams.get("productId");
  useEffect(() => {
    if (queryProductId && products.length > 0 && isFranchiseAdmin) {
      const prod = products.find((p: any) => p.id === queryProductId);
      if (prod) {
        setItems([{
          productId: prod.id,
          productName: prod.name,
          unit: prod.unit || "kg",
          requestedQuantity: 10,
        }]);
        setShowCreateModal(true);
      }
    }
  }, [queryProductId, products, isFranchiseAdmin]);

  // Real-time custom event refresh listener
  useEffect(() => {
    const handleRefresh = () => fetchAll();
    window.addEventListener("erp:refresh-product-requests", handleRefresh);
    return () => window.removeEventListener("erp:refresh-product-requests", handleRefresh);
  }, [fetchAll]);

  // A link to one request opens the tab that request is in.
  const openedId = useRef<string | null>(null);
  useEffect(() => {
    const linked = highlightedId ? requests.find((r) => r.id === highlightedId) : null;
    if (!linked || openedId.current === linked.id) return;
    openedId.current = linked.id;
    setStatusFilter(linked.status);
    setTimeout(() => document.getElementById(`request-${linked.id}`)?.scrollIntoView?.({ block: "center" }), 0);
  }, [highlightedId, requests]);

  // Create Form Helpers
  const addItem = () => {
    setItems((prev) => [...prev, { productId: "", productName: "", requestedQuantity: 1, unit: "kg" }]);
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const updateItem = (index: number, field: keyof ProductItem, value: any) => {
    setItems((prev) =>
      prev.map((it, idx) => {
        if (idx !== index) return it;
        if (field === "productId") {
          const prod = products.find((p: any) => p.id === value);
          return {
            ...it,
            productId: value,
            productName: prod?.name ?? "",
            unit: prod?.unit || "kg", // Unit derived automatically from Product Master
          };
        }
        return { ...it, [field]: value };
      })
    );
  };

  // Submit New Request
  const handleCreateRequest = async () => {
    if (!isFranchiseAdmin) {
      toast.error("Only Franchise Admins can submit product requests");
      return;
    }
    const fid = user?.franchiseId;
    if (!fid) {
      toast.error("Your user account is not linked to any franchise branch");
      return;
    }

    if (items.length === 0 || items.some((it) => !it.productId)) {
      toast.error("Please select a product for each line");
      return;
    }

    if (items.some((it) => !Number.isFinite(it.requestedQuantity) || it.requestedQuantity <= 0)) {
      toast.error("Quantity must be greater than zero");
      return;
    }

    const uniqueProductIds = new Set(items.map((item) => item.productId));
    if (uniqueProductIds.size !== items.length) {
      toast.error("The same product cannot be added twice");
      return;
    }

    setSaving(true);
    try {
      const res = await franchiseProductRequestsApi.create({
        franchiseId: fid,
        requestNotes: requestNotes.trim() || undefined,
        products: items.map(({ productId, productName, unit, requestedQuantity }) => ({
          productId,
          productName,
          unit,
          requestedQuantity: Number(requestedQuantity),
        })),
      });

      const created = res?.data;
      const reqNum = created?.requestNumber || "";
      const fName = (user as any)?.franchiseName || (user as any)?.franchise?.name || "Blackbulls";

      window.dispatchEvent(
        new CustomEvent("erp:notify-stock-request", {
          detail: {
            franchiseId: fid,
            franchiseName: fName,
            requestNumber: reqNum,
            id: created?.id || "",
            products: items.map(({ productName, requestedQuantity, unit }) => ({
              productName,
              requestedQuantity: Number(requestedQuantity),
              unit: unit || "KG",
            })),
          },
        })
      );

      toast.success(reqNum ? `Product request ${reqNum} submitted to Central HQ!` : "Product request submitted to Central HQ!");
      setShowCreateModal(false);
      setStatusFilter("PENDING");
      setRequestNotes("");
      setItems([{ productId: "", productName: "", requestedQuantity: 1, unit: "kg" }]);
      await fetchAll();
    } catch (e: any) {
      console.error("Failed to submit request:", e);
      toast.error(e?.response?.data?.error ?? "Failed to submit product request");
    } finally {
      setSaving(false);
    }
  };

  const isLineRejected = (it: ProductItem) => it.approvedQuantity === 0;
  const allLinesRejected = !!approveModal?.items.length && approveModal.items.every(isLineRejected);

  /** What HQ holds of a product now, or null when the product list does not show it. */
  const hqStockOf = (productId: string): number | null => {
    const stock = products.find((p: any) => p.id === productId)?.currentStock;
    return stock === undefined || stock === null ? null : Number(stock);
  };

  const changeApproveLine = (index: number, change: Partial<ProductItem>) =>
    setApproveModal(prev => prev ? { ...prev, items: prev.items.map((it, i) => i === index ? { ...it, ...change } : it) } : null);

  // Super Admin: Approve with Item Quantities
  const handleConfirmApproval = async () => {
    if (!isAdmin || !approveModal) return;
    // Nothing left to supply: this is a rejection of the request, which needs a reason.
    if (allLinesRejected) {
      const reasons = approveModal.items.filter(it => it.adminNote?.trim()).map(it => `${it.productName}: ${it.adminNote!.trim()}`);
      setRejectModal({ id: approveModal.id, reason: reasons.join(", ") || approveModal.note.trim() });
      setApproveModal(null);
      return;
    }
    const rejected = approveModal.items.filter(isLineRejected).length;
    setSaving(true);
    try {
      await franchiseProductRequestsApi.approve(approveModal.id, {
        adminResponse: approveModal.note.trim() || undefined,
        items: approveModal.items.map((it) => ({
          productId: it.productId,
          approvedQuantity: Number(it.approvedQuantity ?? it.requestedQuantity),
          itemStatus: (it.approvedQuantity ?? it.requestedQuantity) === 0
            ? "REJECTED"
            : (it.approvedQuantity ?? it.requestedQuantity) < it.requestedQuantity
            ? "PARTIALLY_APPROVED"
            : "APPROVED",
          adminNote: isLineRejected(it) ? it.adminNote?.trim() || undefined : undefined,
        })),
      });
      toast.success(rejected ? `Approved ${approveModal.items.length - rejected}, rejected ${rejected}` : "Request approved successfully");
      setApproveModal(null);
      await fetchAll();
    } catch (e: any) {
      console.error("Failed to approve request:", e);
      toast.error(e?.response?.data?.error ?? "Failed to approve request");
    } finally {
      setSaving(false);
    }
  };

  // Super Admin: Reject with Reason
  const handleConfirmRejection = async () => {
    if (!isAdmin || !rejectModal) return;
    if (!rejectModal.reason.trim()) {
      toast.error("Please provide a reason for rejection");
      return;
    }
    setSaving(true);
    try {
      await franchiseProductRequestsApi.reject(rejectModal.id, {
        rejectionReason: rejectModal.reason.trim(),
      });
      toast.success("Request rejected");
      setRejectModal(null);
      await fetchAll();
    } catch (e: any) {
      console.error("Failed to reject request:", e);
      toast.error(e?.response?.data?.error ?? "Failed to reject request");
    } finally {
      setSaving(false);
    }
  };

  // Franchise Admin: Cancel PENDING Request
  const handleConfirmCancellation = async () => {
    if (!isFranchiseAdmin || !cancelModal) return;
    setSaving(true);
    try {
      await franchiseProductRequestsApi.cancel(cancelModal.id, {
        cancellationReason: cancelModal.reason.trim() || undefined,
      });
      toast.success("Request cancelled");
      setCancelModal(null);
      await fetchAll();
    } catch (e: any) {
      console.error("Failed to cancel request:", e);
      toast.error(e?.response?.data?.error ?? "Failed to cancel request");
    } finally {
      setSaving(false);
    }
  };

  // Filter requests
  const filteredRequests = requests.filter((req) => {
    if (statusFilter !== "ALL" && req.status !== statusFilter) return false;
    if (isAdmin && franchiseFilter !== "ALL") {
      const matchFid = req.franchiseId === franchiseFilter || req.franchise?.id === franchiseFilter;
      if (!matchFid) return false;
    }
    if (fromDate) {
      if (new Date(req.createdAt) < new Date(fromDate)) return false;
    }
    if (toDate) {
      const end = new Date(toDate);
      end.setHours(23, 59, 59, 999);
      if (new Date(req.createdAt) > end) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matchName = (req.franchise?.name ?? "").toLowerCase().includes(q);
      const matchReqNum = (req.requestNumber ?? "").toLowerCase().includes(q);
      const matchId = (req.id ?? "").toLowerCase().includes(q);
      const matchNotes = (req.notes ?? req.requestNotes ?? "").toLowerCase().includes(q);
      const prods: any[] = req.products ?? (req.details as any)?.products ?? [];
      const matchProducts = prods.some((p: any) =>
        (p.productName ?? "").toLowerCase().includes(q)
      );
      if (!matchName && !matchReqNum && !matchId && !matchNotes && !matchProducts) {
        return false;
      }
    }
    return true;
  });

  const pendingCount = requests.filter((r) => r.status === "PENDING").length;

  if (authLoading) {
    return (
      <div className="py-24 text-center space-y-3">
        <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-sm font-semibold text-gray-500">Checking permissions...</p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4 pb-12">
      {/* ── Pending Alert Banner for HQ ──────────────────────── */}
      {isAdmin && pendingCount > 0 && statusFilter !== "PENDING" && (
        <div className="flex items-center justify-between px-4 py-2.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-amber-700 dark:text-amber-300">
          <div className="flex items-center gap-3">
            <div className="w-3 h-3 rounded-full bg-amber-500 animate-ping shrink-0" />
            <span className="text-sm font-bold">
              {pendingCount} Franchise Request{pendingCount > 1 ? "s" : ""} awaiting Super Admin review & approval
            </span>
          </div>
          <button
            onClick={() => setStatusFilter("PENDING")}
            className="text-xs font-black bg-amber-500 text-white px-3.5 py-1.5 rounded-xl hover:bg-amber-600 transition-all"
          >
            Review Pending
          </button>
        </div>
      )}

      {/* ── Filter Controls & Search Bar ─────────────────────── */}
      <div className="bg-white dark:bg-card rounded-3xl border border-gray-100 dark:border-white/5 p-4 space-y-3">
        <div className="flex flex-col-reverse lg:flex-row lg:items-start justify-between gap-3">
          {/* Status Tabs */}
          <div role="tablist" aria-label="Request status" className="flex items-center gap-1.5 flex-wrap">
            {TABS.map((s) => {
              const count = s === "ALL" ? requests.length : requests.filter((r) => r.status === s).length;
              const active = statusFilter === s;
              return (
                <button
                  key={s}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(s)}
                  className={clsx(
                    "flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-bold transition-colors",
                    active
                      ? "bg-orange-500 text-white shadow-sm"
                      : "bg-gray-100 dark:bg-white/5 text-gray-700 dark:text-slate-300 hover:bg-orange-50 hover:text-orange-600"
                  )}
                >
                  {s !== "ALL" && <span className={clsx("w-2 h-2 rounded-full", active ? "bg-white" : STATUS_CONFIG[s].dot)} />}
                  {s === "ALL" ? "All" : STATUS_CONFIG[s].label}
                  <span className={clsx("min-w-[1.5rem] text-center px-1.5 rounded-md text-xs", active ? "bg-white/25" : "bg-white dark:bg-white/10")}>{count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={fetchAll}
              disabled={loading}
              className="p-2.5 rounded-xl border border-gray-200 dark:border-white/10 hover:bg-gray-50 dark:hover:bg-white/5 text-gray-500 dark:text-slate-400 hover:text-orange-500"
              title="Refresh requests"
            >
              <RefreshCw size={16} className={clsx(loading && "animate-spin text-orange-500")} />
            </button>
            {/* New Request Button - ONLY FOR FRANCHISE ADMIN */}
            {isFranchiseAdmin && (
              <button
                onClick={() => setShowCreateModal(true)}
                className="flex items-center gap-1.5 bg-orange-500 hover:bg-orange-600 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-sm"
              >
                <Plus size={16} strokeWidth={2.5} /> New Product Request
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-3 items-center justify-between pt-2 border-t border-gray-100 dark:border-white/5">
          <div className="flex items-center gap-2.5 w-full md:w-auto flex-wrap">
            {isAdmin && franchises.length > 0 && (
              <select
                value={franchiseFilter}
                onChange={(e) => setFranchiseFilter(e.target.value)}
                className="bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-2xl px-3 py-2 text-xs font-semibold text-gray-700 dark:text-slate-300 focus:outline-none"
              >
                <option value="ALL">All Franchises</option>
                {franchises.map((f: any) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1.5 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-2xl px-3 py-1.5 text-xs text-gray-500">
              <Calendar size={13} />
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="bg-transparent text-xs text-gray-700 dark:text-slate-300 focus:outline-none"
                title="From date"
              />
              <span>to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="bg-transparent text-xs text-gray-700 dark:text-slate-300 focus:outline-none"
                title="To date"
              />
              {(fromDate || toDate) && (
                <button onClick={() => { setFromDate(""); setToDate(""); }} className="text-gray-400 hover:text-red-500">
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          <div className="relative w-full md:w-72">
            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input aria-label="Search request #, product, branch"
              type="text"
              placeholder="Search request #, product, branch..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-2xl pl-9 pr-8 py-2 text-xs font-semibold placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Direct URL 403 Unauthorized Access Guard ────────── */}
      {isFranchiseAdmin && highlightedId && !loading && !requests.some(r => r.id === highlightedId) && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/40 rounded-2xl flex items-center justify-between gap-3 text-xs text-rose-600 dark:text-rose-400 font-bold animate-in fade-in">
          <div className="flex items-center gap-2">
            <ShieldCheck size={18} className="text-rose-500 shrink-0" />
            <span>403 Forbidden: You do not have permission to view or manage stock requests belonging to another franchise branch.</span>
          </div>
          <Link href="/franchise/requests" className="underline hover:opacity-80">
            View My Requests
          </Link>
        </div>
      )}

      {/* ── Request List ─────────────────────────────────────── */}
      {loading ? (
        <div className="py-24 text-center space-y-3">
          <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-gray-400">Loading requests...</p>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="py-20 text-center bg-white dark:bg-card rounded-3xl border border-gray-100 dark:border-white/5 p-8 space-y-3">
          <div className="w-14 h-14 bg-gray-100 dark:bg-white/5 rounded-full flex items-center justify-center mx-auto text-gray-400">
            <CheckCircle2 size={28} />
          </div>
          <p className="text-base font-bold text-gray-800 dark:text-slate-200">
            {statusFilter === "ALL" ? "No requests found" : `No ${STATUS_CONFIG[statusFilter].label.toLowerCase()} requests`}
          </p>
          <p className="text-xs text-gray-400 max-w-sm mx-auto">
            {searchQuery || fromDate || toDate || franchiseFilter !== "ALL"
              ? "Try adjusting your filters or search keywords."
              : requests.length > 0
              ? isAdmin ? "Requests already handled are under the tabs above." : "Your other requests are under the tabs above."
              : isFranchiseAdmin
              ? "You haven't placed any product requests yet. Click 'New Product Request' to start."
              : "No product requests found in the system."}
          </p>
          {statusFilter !== "ALL" && requests.length > 0 && (
            <button onClick={() => setStatusFilter("ALL")} className="px-4 py-2 rounded-xl border border-gray-200 dark:border-white/10 text-sm font-bold text-gray-700 dark:text-slate-300 hover:border-orange-300 hover:text-orange-600">
              View all requests
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRequests.map((req) => {
            const prods: ProductItem[] = req.products ?? (req.details as any)?.products ?? [];
            const isHighlighted = highlightedId === req.id;
            // Until HQ decides there is nothing to show per product but the quantity asked for.
            const showDecision = prods.some(p => p.approvedQuantity !== undefined);
            const showDispatched = prods.some(p => p.dispatchedQuantity !== undefined);
            const showReceived = prods.some(p => p.receivedQuantity !== undefined);
            const statusStyle = STATUS_CONFIG[req.status as ReqStatus] ?? STATUS_CONFIG.PENDING;
            const reqNumber = req.requestNumber || `FPR-${new Date(req.createdAt).getFullYear()}-${String(req.id).slice(0, 4).toUpperCase()}`;

            return (
              <div
                key={req.id}
                id={`request-${req.id}`}
                className={clsx(
                  "bg-white dark:bg-card rounded-2xl border border-l-4 px-4 py-3.5 transition-shadow space-y-3",
                  statusStyle.edge,
                  isHighlighted
                    ? "border-y-orange-500 border-r-orange-500 ring-2 ring-orange-500/20"
                    : "border-y-gray-200 border-r-gray-200 dark:border-y-white/10 dark:border-r-white/10 hover:shadow-md"
                )}
              >
                {/* Header Row */}
                <div className="flex items-center justify-between gap-x-3 gap-y-1 flex-wrap">
                  <div className="flex items-center gap-x-2.5 gap-y-1 flex-wrap min-w-0">
                    <h3 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-1.5">
                      <Building2 size={15} className="text-orange-500 shrink-0" />
                      {req.franchise?.name ?? "Franchise Branch"}
                    </h3>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-orange-50 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-900/30">
                      {reqNumber}
                    </span>
                    <span className="text-xs text-gray-500 dark:text-slate-400 font-medium">
                      {formatDateTime(req.createdAt)}
                      {req.requestedBy && ` · by ${req.requestedBy}`}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className={clsx("px-3 py-1 rounded-lg text-xs font-bold border", statusStyle.badge)}>
                      {statusStyle.label}
                    </span>
                    <button
                      onClick={() => setHistoryModal({ request: req })}
                      className="p-1 hover:bg-gray-100 dark:hover:bg-white/5 rounded-lg text-gray-400 hover:text-gray-600 transition-colors"
                      title="View Audit History"
                    >
                      <History size={14} />
                    </button>
                  </div>
                </div>

                {/* Branch Note */}
                {(req.notes || req.requestNotes) && (
                  <div className="px-3 py-1.5 bg-amber-50/60 dark:bg-amber-900/10 border border-amber-200/60 dark:border-amber-800/20 rounded-lg text-xs text-amber-900 dark:text-amber-300 flex items-start gap-2">
                    <MessageSquare size={14} className="shrink-0 mt-0.5 text-amber-600" />
                    <div>
                      <span className="font-black">Branch Request Note:</span> {req.notes || req.requestNotes}
                    </div>
                  </div>
                )}

                {/* HQ Admin Response / Rejection Reason */}
                {req.adminResponse && !req.rejectionReason && (
                  <div className="px-3 py-1.5 bg-blue-50/60 dark:bg-blue-900/10 border border-blue-200/60 dark:border-blue-800/30 rounded-lg text-xs text-blue-900 dark:text-blue-300 flex items-start gap-2">
                    <ShieldCheck size={14} className="shrink-0 mt-0.5 text-blue-500" />
                    <div>
                      <span className="font-black">Central HQ Response:</span> {req.adminResponse}
                    </div>
                  </div>
                )}

                {req.rejectionReason && (
                  <div className="px-3 py-1.5 bg-red-50/60 dark:bg-red-900/10 border border-red-200/60 dark:border-red-800/30 rounded-lg text-xs text-red-900 dark:text-red-300 flex items-start gap-2">
                    <XCircle size={14} className="shrink-0 mt-0.5 text-red-500" />
                    <div>
                      <span className="font-black">Rejection Reason:</span> {req.rejectionReason}
                    </div>
                  </div>
                )}

                {/* ── Product Items Matrix ────────────────────── */}
                <div className="overflow-x-auto rounded-xl border border-gray-100 dark:border-white/5">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-gray-50 dark:bg-white/5 text-gray-500 dark:text-slate-400 font-semibold text-xs border-b border-gray-100 dark:border-white/5">
                      <tr>
                        <th className="py-2 px-3">Product</th>
                        <th className="py-2 px-3 text-center">Unit</th>
                        <th className="py-2 px-3 text-center">Requested</th>
                        {showDecision && <th className="py-2 px-3 text-center">Approved</th>}
                        {showDispatched && <th className="py-2 px-3 text-center">Dispatched</th>}
                        {showReceived && <th className="py-2 px-3 text-center">Received</th>}
                        {showDecision && <th className="py-2 px-3 text-right">Status</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-white/5 font-medium">
                      {prods.map((item, idx) => (
                        <tr key={idx} className="hover:bg-gray-50/50 dark:hover:bg-white/[0.02]">
                          <td className="py-2 px-3 font-bold text-gray-900 dark:text-white">
                            {item.productName}
                            {item.itemStatus === "REJECTED" && item.adminNote && (
                              <p className="text-[11px] font-medium text-red-500">{item.adminNote}</p>
                            )}
                          </td>
                          <td className="py-2 px-3 text-center text-gray-500">{item.unit}</td>
                          <td className="py-2 px-3 text-center font-bold text-gray-800 dark:text-slate-200">
                            {item.requestedQuantity}
                          </td>
                          {showDecision && <td className="py-2 px-3 text-center font-bold text-blue-600 dark:text-blue-400">
                            {item.approvedQuantity !== undefined ? item.approvedQuantity : "-"}
                          </td>}
                          {showDispatched && (
                            <td className="py-2 px-3 text-center font-bold text-indigo-600 dark:text-indigo-400">
                              {item.dispatchedQuantity ?? "-"}
                            </td>
                          )}
                          {showReceived && (
                            <td className="py-2 px-3 text-center font-bold text-emerald-600 dark:text-emerald-400">
                              {item.receivedQuantity ?? "-"}
                            </td>
                          )}
                          {showDecision && <td className="py-2 px-3 text-right">
                            <span className={clsx(
                              "text-xs font-bold capitalize px-2 py-0.5 rounded-md whitespace-nowrap",
                              item.itemStatus === "REJECTED"
                                ? "bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400"
                                : "bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-slate-300"
                            )}>
                              {(item.itemStatus || req.status).replace(/_/g, " ").toLowerCase()}
                            </span>
                          </td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* ── Action Buttons Footer ──────────────────── */}
                <div className="flex items-center justify-between flex-wrap gap-x-4 gap-y-2">
                  <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-gray-500 dark:text-slate-400 font-medium">
                    {!["REJECTED", "CANCELLED"].includes(req.status) && (
                      <div className="flex items-center gap-1 flex-wrap">
                        {[
                          { step: "Requested", done: true },
                          { step: "Approved", done: ["APPROVED", "PROCESSING", "DISPATCHED", "DELIVERED"].includes(req.status) },
                          { step: "Processing", done: ["PROCESSING", "DISPATCHED", "DELIVERED"].includes(req.status) },
                          { step: "Dispatched", done: ["DISPATCHED", "DELIVERED"].includes(req.status) },
                          { step: "Delivered", done: req.status === "DELIVERED" },
                        ].map((st, i) => (
                          <span key={st.step} className={clsx("flex items-center gap-1", st.done && "text-emerald-600 dark:text-emerald-400 font-bold")}>
                            {i > 0 && <ChevronRight size={11} className="text-gray-300 dark:text-gray-600" />}
                            {st.done && <Check size={11} strokeWidth={3} />}
                            {st.step}
                          </span>
                        ))}
                      </div>
                    )}
                    <span>
                    {req.status === "APPROVED" && (req.orderNumber ? `Approved. Order ${req.orderNumber} placed with HQ.` : "Approved. Order placed with HQ.")}
                    {req.status === "PROCESSING" && "HQ is preparing the order."}
                    {req.status === "DISPATCHED" && "Goods in transit. Confirm the receipt on the order."}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {req.orderNumber && (
                      <Link
                        href={`/franchise-orders?search=${encodeURIComponent(req.orderNumber)}`}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-xs font-bold shadow-sm transition-all"
                      >
                        Open Order {req.orderNumber} <ArrowUpRight size={13} />
                      </Link>
                    )}

                    {/* Super Admin Operations */}
                    {isAdmin && req.status === "PENDING" && (
                      <>
                        <button
                          onClick={() => setApproveModal({
                            id: req.id,
                            items: prods.map(p => ({ ...p, approvedQuantity: p.requestedQuantity, itemStatus: "APPROVED" })),
                            note: ""
                          })}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg text-xs font-bold shadow-sm transition-all"
                        >
                          <CheckCircle2 size={13} /> Review & Approve
                        </button>
                        <button
                          onClick={() => setRejectModal({ id: req.id, reason: "" })}
                          className="flex items-center gap-1.5 px-3 py-1.5 border border-red-200 dark:border-red-800/40 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/10 rounded-lg text-xs font-bold transition-all"
                        >
                          <XCircle size={13} /> Reject Request
                        </button>
                      </>
                    )}

                    {/* Franchise Admin Operations */}
                    {isFranchiseAdmin && req.status === "PENDING" && (
                      <button
                        onClick={() => setCancelModal({ id: req.id, reason: "" })}
                        className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 dark:border-white/10 text-gray-600 dark:text-slate-300 hover:text-red-500 hover:border-red-200 hover:bg-red-50 dark:hover:bg-red-900/10 rounded-lg text-xs font-bold transition-all"
                      >
                        <Trash2 size={13} /> Cancel Request
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── 1. New Request Modal (Franchise Admin) ────────────── */}
      {showCreateModal && isFranchiseAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-[#12141c] rounded-3xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col border border-gray-100 dark:border-white/10 overflow-hidden">
            <div className="p-6 border-b border-gray-100 dark:border-white/5 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black text-gray-900 dark:text-white">New Product Request</h2>
                <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                  Request finished goods supply from Central Home House production
                </p>
              </div>
              <button onClick={() => setShowCreateModal(false)} className="p-2 text-gray-400 hover:text-gray-600">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <label className="text-xs font-bold text-gray-700 dark:text-slate-300">
                    Products & Quantities *
                  </label>
                  <button onClick={addItem} className="flex items-center gap-1 text-xs font-bold text-orange-500 hover:text-orange-600">
                    <Plus size={14} /> Add Product
                  </button>
                </div>

                <div className="space-y-2.5">
                  {items.map((item, i) => (
                    <div key={i} className="grid grid-cols-12 gap-2 items-center bg-gray-50 dark:bg-white/5 p-2.5 rounded-2xl border border-gray-200/70 dark:border-white/5">
                      <div className="col-span-6">
                        <select
                          value={item.productId}
                          onChange={(e) => updateItem(i, "productId", e.target.value)}
                          className="w-full bg-white dark:bg-[#181b26] text-gray-900 dark:text-white border border-gray-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                        >
                          <option value="" className="text-gray-400">Select product...</option>
                          {products.map((p: any) => (
                            <option key={p.id} value={p.id} className="text-gray-900 dark:text-white py-1">
                              {p.name} {p.sku ? `(${p.sku})` : ""} · [{p.unit || "kg"}]
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-3">
                        <input
                          type="number"
                          min={1}
                          step="any"
                          placeholder="Qty"
                          value={item.requestedQuantity || ""}
                          onChange={(e) => updateItem(i, "requestedQuantity", Number(e.target.value))}
                          className="w-full bg-white dark:bg-[#181b26] border border-gray-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                        />
                      </div>

                      {/* Product unit is read-only from Product Master */}
                      <div className="col-span-2">
                        <input
                          type="text"
                          readOnly
                          value={item.unit || "kg"}
                          className="w-full bg-gray-100 dark:bg-white/10 border border-transparent rounded-xl px-2 py-2 text-xs font-bold text-gray-500 text-center cursor-not-allowed"
                          title="Product Unit (read-only from Master)"
                        />
                      </div>

                      <div className="col-span-1 flex justify-center">
                        {items.length > 1 && (
                          <button onClick={() => removeItem(i)} className="p-1 text-gray-400 hover:text-red-500">
                            <X size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1.5">
                  Optional Branch Note
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Urgent demand for upcoming festival weekend..."
                  value={requestNotes}
                  onChange={(e) => setRequestNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-2xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 resize-none font-medium"
                />
              </div>
            </div>

            <div className="p-6 border-t border-gray-100 dark:border-white/5 flex gap-3 justify-end bg-gray-50/50 dark:bg-white/[0.02]">
              <button onClick={() => setShowCreateModal(false)} className="px-5 py-2.5 rounded-2xl border border-gray-200 dark:border-white/10 text-xs font-bold text-gray-600 dark:text-slate-300">
                Cancel
              </button>
              <button
                onClick={handleCreateRequest}
                disabled={saving || items.every((it) => !it.productId)}
                className="px-6 py-2.5 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white rounded-2xl text-xs font-bold shadow-lg shadow-orange-500/20"
              >
                {saving ? "Submitting..." : "Submit Product Request"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 2. Review & Approve Modal (Super Admin) ─────────── */}
      {approveModal && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-[#12141c] rounded-3xl shadow-2xl w-full max-w-lg p-6 space-y-4 border border-gray-100 dark:border-white/10">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                <CheckCircle2 size={18} /> Review & Approve Demand
              </h2>
              <button onClick={() => setApproveModal(null)} className="p-1 text-gray-400">
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-gray-500">
              Lower the quantity, or press Reject on a product HQ cannot send. The rest is still approved.
            </p>

            <div className="space-y-2 max-h-[45vh] overflow-y-auto pr-1">
              {approveModal.items.map((item, idx) => {
                const rejected = isLineRejected(item);
                const stock = hqStockOf(item.productId);
                const short = stock !== null && stock < item.requestedQuantity;
                return (
                  <div key={item.productId} className={clsx(
                    "p-3 rounded-2xl border text-xs space-y-2",
                    rejected ? "bg-red-50/60 dark:bg-red-900/10 border-red-200 dark:border-red-800/40" : "bg-gray-50 dark:bg-white/5 border-gray-100 dark:border-white/5"
                  )}>
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="min-w-0">
                        <p className={clsx("font-bold", rejected ? "text-gray-400 line-through" : "text-gray-900 dark:text-white")}>{item.productName}</p>
                        <p className="text-[11px] text-gray-500 dark:text-slate-400">
                          Requested: {item.requestedQuantity} {item.unit}
                          {stock !== null && (
                            <span className={clsx("ml-2 font-bold", short ? "text-red-500" : "text-emerald-600 dark:text-emerald-400")}>HQ stock: {stock}</span>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {rejected ? (
                          <>
                            <span className="font-bold text-red-600 dark:text-red-400">Rejected</span>
                            <button
                              type="button"
                              aria-label={`Undo reject ${item.productName}`}
                              onClick={() => changeApproveLine(idx, { approvedQuantity: item.requestedQuantity, adminNote: undefined })}
                              className="px-3 py-1.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-card font-bold text-gray-600 dark:text-slate-300"
                            >
                              Undo
                            </button>
                          </>
                        ) : (
                          <>
                            <input
                              type="number"
                              min={1}
                              max={item.requestedQuantity}
                              aria-label={`Approve quantity of ${item.productName}`}
                              value={item.approvedQuantity ?? ""}
                              onChange={(e) => changeApproveLine(idx, { approvedQuantity: e.target.value === "" ? undefined : Number(e.target.value) })}
                              className="w-20 bg-white dark:bg-card border border-gray-200 dark:border-white/10 rounded-xl px-2.5 py-1.5 text-xs font-bold text-center"
                            />
                            <button
                              type="button"
                              aria-label={`Reject ${item.productName}`}
                              onClick={() => changeApproveLine(idx, { approvedQuantity: 0, adminNote: short ? "Not enough stock at HQ" : "" })}
                              className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-red-200 dark:border-red-800/40 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/10 font-bold"
                            >
                              <XCircle size={13} /> Reject
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {rejected && (
                      <input
                        type="text"
                        aria-label={`Reason for rejecting ${item.productName}`}
                        value={item.adminNote ?? ""}
                        onChange={(e) => changeApproveLine(idx, { adminNote: e.target.value })}
                        placeholder="Reason the branch will see (optional)"
                        className="w-full bg-white dark:bg-card border border-red-200 dark:border-red-800/40 rounded-xl px-3 py-1.5 text-xs"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                HQ Admin Response Note (Optional)
              </label>
              <textarea
                rows={2}
                value={approveModal.note}
                onChange={(e) => setApproveModal(prev => prev ? { ...prev, note: e.target.value } : null)}
                placeholder="Add notes for the franchise regarding production timeline or allocation..."
                className="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl resize-none"
              />
            </div>

            <div className="flex gap-3 justify-end pt-2">
              <button onClick={() => setApproveModal(null)} className="px-4 py-2 rounded-xl border border-gray-200 dark:border-white/10 text-xs font-bold text-gray-600">
                Cancel
              </button>
              <button
                onClick={handleConfirmApproval}
                disabled={saving || approveModal.items.some(it => it.approvedQuantity === undefined)}
                className={clsx("px-5 py-2 text-white rounded-xl text-xs font-bold disabled:opacity-50", allLinesRejected ? "bg-red-500 hover:bg-red-600" : "bg-emerald-500 hover:bg-emerald-600")}
              >
                {saving ? "Approving..." : allLinesRejected ? "Reject Whole Request" : "Confirm Approval"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 3. Reject Request Modal (Super Admin) ────────────── */}
      {rejectModal && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-[#12141c] rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-gray-100 dark:border-white/10">
            <h2 className="text-base font-black text-red-500 flex items-center gap-2">
              <XCircle size={18} /> Reject Product Request
            </h2>
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                Rejection Reason *
              </label>
              <textarea
                rows={3}
                value={rejectModal.reason}
                onChange={(e) => setRejectModal(prev => prev ? { ...prev, reason: e.target.value } : null)}
                placeholder="State the reason for rejecting this request..."
                className="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl resize-none"
              />
            </div>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setRejectModal(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">
                Cancel
              </button>
              <button onClick={handleConfirmRejection} disabled={saving || !rejectModal.reason.trim()} className="px-5 py-2 bg-red-500 hover:bg-red-600 text-white rounded-xl text-xs font-bold">
                {saving ? "Rejecting..." : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 4. Cancel Request Modal (Franchise Admin) ───────── */}
      {cancelModal && isFranchiseAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-[#12141c] rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-gray-100 dark:border-white/10">
            <h2 className="text-base font-black text-gray-800 dark:text-white flex items-center gap-2">
              <Trash2 size={18} className="text-red-500" /> Cancel Pending Request
            </h2>
            <p className="text-xs text-gray-500">
              Are you sure you want to cancel this request? The status will update to <strong>CANCELLED</strong> in the audit log.
            </p>
            <div>
              <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                Cancellation Reason (Optional)
              </label>
              <textarea
                rows={2}
                value={cancelModal.reason}
                onChange={(e) => setCancelModal(prev => prev ? { ...prev, reason: e.target.value } : null)}
                placeholder="Specify reason for cancelling..."
                className="w-full px-3 py-2 text-xs bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl resize-none"
              />
            </div>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setCancelModal(null)} className="px-4 py-2 rounded-xl border text-xs font-bold">
                Close
              </button>
              <button onClick={handleConfirmCancellation} disabled={saving} className="px-5 py-2 bg-red-500 hover:bg-red-600 text-white rounded-xl text-xs font-bold">
                {saving ? "Cancelling..." : "Confirm Cancel"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 9. Audit History Modal ──────────────────────────── */}
      {historyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white dark:bg-[#12141c] rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4 border border-gray-100 dark:border-white/10 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
                <History size={18} /> Lifecycle Audit History
              </h2>
              <button onClick={() => setHistoryModal(null)} className="p-1 text-gray-400">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              {(historyModal.request.statusHistory || [
                {
                  action: "REQUEST_CREATED",
                  fromStatus: "NONE",
                  toStatus: "PENDING",
                  performedBy: historyModal.request.requestedBy || "Franchise Admin",
                  performedAt: historyModal.request.createdAt,
                  note: historyModal.request.notes || historyModal.request.requestNotes,
                },
                ...(historyModal.request.status !== "PENDING" ? [{
                  action: `STATUS_${historyModal.request.status}`,
                  fromStatus: "PENDING",
                  toStatus: historyModal.request.status,
                  performedBy: historyModal.request.status === "CANCELLED" ? "Franchise Admin" : "Central HQ",
                  performedAt: historyModal.request.updatedAt || historyModal.request.createdAt,
                  note: historyModal.request.adminResponse || historyModal.request.rejectionReason,
                }] : [])
              ]).map((hist: any, i: number) => (
                <div key={i} className="p-3 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-100 dark:border-white/5 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold">
                    <span className="text-orange-600 dark:text-orange-400">{hist.action || "Status Change"}</span>
                    <span className="text-[10px] text-gray-400">
                      {new Date(hist.performedAt).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 dark:text-slate-300">
                    By: <strong>{hist.performedBy}</strong> {hist.performedByRole ? `(${hist.performedByRole})` : ""}
                  </p>
                  {hist.note && (
                    <p className="text-[11px] text-gray-500 italic bg-white dark:bg-card p-2 rounded-xl mt-1">
                      &ldquo;{hist.note}&rdquo;
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2">
              <button onClick={() => setHistoryModal(null)} className="px-5 py-2 bg-gray-100 dark:bg-white/5 hover:bg-gray-200 rounded-xl text-xs font-bold">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function FranchiseRequestsPage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 text-center space-y-3">
          <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-gray-400">Loading...</p>
        </div>
      }
    >
      <FranchiseRequestsContent />
    </Suspense>
  );
}
