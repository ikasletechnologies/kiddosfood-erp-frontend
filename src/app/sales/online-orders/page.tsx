"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import { AlertTriangle, Ban, CheckCircle2, ChevronLeft, ChevronRight, Globe, Package, RefreshCw, Search, Truck, X } from "lucide-react";
import { onlineOrdersApi, OnlineOrder, OnlineOrderList } from "@/lib/api/online-orders.api";
import { WEBSITE_ORDER_ARRIVED, WEBSITE_ORDERS_SEEN } from "@/lib/use-unseen-website-orders";
import { useToast } from "@/context/ToastContext";
import { Modal } from "@/components/ui/Modal";
import LoadErrorNotice from "@/components/ui/LoadErrorNotice";
import { formatDateTime } from "@/lib/utils";

const TABS = [
  { key: "", label: "All" },
  { key: "NEW", label: "New" },
  { key: "PACKED", label: "Packed" },
  { key: "SHIPPED", label: "Shipped" },
  { key: "DELIVERED", label: "Delivered" },
  { key: "CANCELLED", label: "Cancelled" },
  { key: "PROBLEM", label: "Needs attention" },
] as const;

const STATUS: Record<string, { label: string; tone: string }> = {
  NEW: { label: "New", tone: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/20" },
  PACKED: { label: "Packed", tone: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-300 dark:border-purple-500/20" },
  SHIPPED: { label: "Shipped", tone: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20" },
  DELIVERED: { label: "Delivered", tone: "bg-green-50 text-green-700 border-green-200 dark:bg-green-500/10 dark:text-green-300 dark:border-green-500/20" },
  CANCELLED: { label: "Cancelled", tone: "bg-gray-100 text-gray-600 border-gray-200 dark:bg-white/5 dark:text-slate-400 dark:border-white/10" },
};

const REFRESH_MS = 30_000;
const rupees = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const errorText = (e: any) => e?.response?.data?.error || e?.response?.data?.message || "Something went wrong. Please try again.";

const card = "bg-white dark:bg-card border border-gray-200 dark:border-white/5 rounded-xl shadow-2xs";
const button = "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed";
const primary = clsx(button, "bg-[#f58220] hover:bg-[#e07318] text-white");
const plain = clsx(button, "border border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-white/5");
const danger = clsx(button, "border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10");
const field = "w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#13151f] px-3 py-2 text-sm text-gray-800 dark:text-white outline-none focus:border-[#f58220]";

function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] || STATUS.CANCELLED;
  return <span className={clsx("inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", s.tone)}>{s.label}</span>;
}

/** Orders paid on the website. Packing, shipping and delivery are done here; the website follows. */
export default function OnlineOrdersPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<OnlineOrderList | null>(null);
  const [tab, setTab] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"ship" | "cancel" | null>(null);
  const [parcel, setParcel] = useState({ courierName: "", trackingNumber: "", accountId: "" });
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const seq = ++latest.current;
    setLoading(true);
    try {
      const res = await onlineOrdersApi.list({ status: tab || undefined, search: query || undefined, page });
      if (seq !== latest.current) return;
      setData(res.data);
      setFailed(false);
    } catch {
      if (seq === latest.current) setFailed(true);
    } finally {
      if (seq === latest.current) setLoading(false);
    }
  }, [tab, query, page]);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    window.addEventListener(WEBSITE_ORDER_ARRIVED, load);
    return () => {
      clearInterval(timer);
      window.removeEventListener(WEBSITE_ORDER_ARRIVED, load);
    };
  }, [load]);

  // An order counts as seen once it is listed here while this tab is in front,
  // not when the page only refreshes itself in the background.
  useEffect(() => {
    const ids = (data?.orders || []).filter((o) => !o.seenAt).map((o) => o.id);
    if (!ids.length) return;
    const markSeen = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        await onlineOrdersApi.markSeen(ids);
        window.dispatchEvent(new CustomEvent(WEBSITE_ORDERS_SEEN, { detail: ids }));
      } catch {
        // Still unseen: tried again on the next refresh.
      }
    };
    markSeen();
    document.addEventListener("visibilitychange", markSeen);
    return () => document.removeEventListener("visibilitychange", markSeen);
  }, [data]);

  useEffect(() => {
    const timer = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const order = data?.orders.find((o) => o.id === openId) || null;
  const accounts = data?.accounts || [];
  const unlinked = data?.lastStockSync?.unlinked || [];
  const closeDialog = () => { if (!busy) setDialog(null); };

  const run = async (work: () => Promise<any>, done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await work();
      setDialog(null);
      showToast(done, "success");
      if (res?.data?.problem) showToast(res.data.problem, "warning");
    } catch (e) {
      showToast(errorText(e), "error");
    } finally {
      setBusy(false);
      await load();
    }
  };

  const startShipping = () => {
    setParcel({ courierName: "", trackingNumber: "", accountId: accounts.length === 1 ? accounts[0].id : "" });
    setDialog("ship");
  };

  const actions = (o: OnlineOrder) => {
    const open = o.status === "NEW" || o.status === "PACKED";
    return (
      <>
        {open && <button type="button" className={danger} disabled={busy} onClick={() => setDialog("cancel")}><Ban size={15} /> Cancel and refund</button>}
        {open && o.problem && <button type="button" className={primary} disabled={busy} onClick={() => run(() => onlineOrdersApi.recheck(o.id), "Checked again")}><RefreshCw size={15} /> Check again</button>}
        {o.status === "NEW" && !o.problem && <button type="button" className={primary} disabled={busy} onClick={() => run(() => onlineOrdersApi.pack(o.id), `${o.orderNumber} is packed`)}><Package size={15} /> Mark as packed</button>}
        {o.status === "PACKED" && !o.problem && <button type="button" className={primary} disabled={busy} onClick={startShipping}><Truck size={15} /> Ship and make invoice</button>}
        {o.status === "SHIPPED" && <button type="button" className={primary} disabled={busy} onClick={() => run(() => onlineOrdersApi.deliver(o.id), `${o.orderNumber} is delivered`)}><CheckCircle2 size={15} /> Mark as delivered</button>}
      </>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-background text-gray-800 dark:text-slate-100 p-3 sm:p-6 space-y-4 w-full min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-orange-50 dark:bg-orange-500/10 flex items-center justify-center"><Globe className="h-5 w-5 text-[#f58220]" /></div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold">Website Orders</h1>
            <p className="text-xs text-gray-500 dark:text-slate-400">Orders paid on the website. HQ stock is held as soon as an order arrives.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {data && (
            <span className={clsx("inline-flex items-center gap-1.5 text-xs font-medium", data.connected ? "text-green-700 dark:text-green-400" : "text-amber-700 dark:text-amber-400")}>
              <span className={clsx("h-2 w-2 rounded-full", data.connected ? "bg-green-500" : "bg-amber-500")} />
              {data.connected ? (data.lastStockSync ? `Stock sent ${formatDateTime(data.lastStockSync.at)}` : "Stock not sent yet") : "Website not connected"}
            </span>
          )}
          <button type="button" className={plain} disabled={busy || !data?.connected} onClick={() => run(onlineOrdersApi.syncStock, "Stock sent to the website")}>Send stock now</button>
          <button type="button" className={plain} onClick={load} aria-label="Refresh website orders" title="Refresh"><RefreshCw size={15} className={clsx(loading && "animate-spin")} /></button>
        </div>
      </div>

      <LoadErrorNotice failed={failed ? ["website orders"] : []} onRetry={load} retrying={loading} />

      {unlinked.length > 0 && (
        <details className="rounded-xl border border-amber-200 dark:border-amber-500/20 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <summary className="cursor-pointer font-semibold">{unlinked.length} website product{unlinked.length === 1 ? " is" : "s are"} not linked to the ERP. Give each the same SKU on both sides.</summary>
          <ul className="mt-2 max-h-48 overflow-y-auto list-disc pl-5 space-y-0.5">{unlinked.map((name) => <li key={name}>{name}</li>)}</ul>
        </details>
      )}

      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="relative w-full xl:max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input aria-label="Search website orders" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Order, customer, phone, tracking..." className={clsx(field, "pl-9 pr-8")} />
          {search && <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"><X size={14} /></button>}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
          {TABS.map((t) => {
            const count = t.key ? data?.counts[t.key] : undefined;
            return (
              <button key={t.key} type="button" aria-pressed={tab === t.key} onClick={() => { setTab(t.key); setPage(1); }}
                className={clsx("rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors",
                  tab === t.key ? "bg-[#f58220] border-[#f58220] text-white" : "bg-white dark:bg-card border-gray-200 dark:border-white/10 text-gray-600 dark:text-slate-300 hover:border-gray-300")}>
                {t.label}{count ? ` (${count})` : ""}
              </button>
            );
          })}
        </div>
      </div>

      {!data ? (
        !failed && <div className="py-20 text-center text-sm text-gray-500 dark:text-slate-400"><RefreshCw className="mx-auto mb-2 h-7 w-7 animate-spin text-[#f58220]" />Loading website orders...</div>
      ) : data.orders.length === 0 ? (
        <div className={clsx(card, "p-10 text-center")}>
          <p className="font-bold">No website orders found</p>
          <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
            {tab || query ? "Nothing matches this filter." : data.connected ? "Paid website orders appear here on their own." : "Connect the website in the server settings to receive its orders here."}
          </p>
        </div>
      ) : (
        <div className={clsx(card, "overflow-hidden")}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-white/5 text-left text-[11px] uppercase tracking-wide text-gray-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3 hidden md:table-cell">Customer</th>
                  <th className="px-4 py-3 hidden lg:table-cell">Items</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                {data.orders.map((o) => (
                  <tr key={o.id} onClick={() => setOpenId(o.id)} className="cursor-pointer hover:bg-orange-50/40 dark:hover:bg-white/5">
                    <td className="px-4 py-3">
                      <button type="button" className="font-semibold text-[#d96f12] dark:text-orange-300 hover:underline">{o.orderNumber}</button>
                      <p className="text-xs text-gray-500 dark:text-slate-400">{formatDateTime(o.placedAt)}</p>
                      <p className="text-xs md:hidden">{o.customerName}</p>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell"><p>{o.customerName}</p><p className="text-xs text-gray-500 dark:text-slate-400">{[o.customerPhone, o.address?.city].filter(Boolean).join(" · ")}</p></td>
                    <td className="px-4 py-3 hidden lg:table-cell max-w-[280px]"><p className="truncate text-gray-600 dark:text-slate-300">{o.items.map((i) => `${i.name} × ${i.quantity}`).join(", ")}</p></td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">{rupees(o.total)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={o.status} />
                      {o.problem && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400"><AlertTriangle size={12} /> Needs attention</p>}
                      {o.syncError && <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">Website not updated yet</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.pages > 1 && (
            <div className="flex items-center justify-end gap-3 border-t border-gray-100 dark:border-white/5 px-4 py-2.5 text-xs">
              <span>Page {data.page} of {data.pages}</span>
              <button type="button" aria-label="Previous page" className={plain} disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={14} /></button>
              <button type="button" aria-label="Next page" className={plain} disabled={page >= data.pages} onClick={() => setPage(page + 1)}><ChevronRight size={14} /></button>
            </div>
          )}
        </div>
      )}

      <Modal isOpen={!!order && !dialog} onClose={() => setOpenId(null)} title={order ? `Order ${order.orderNumber}` : ""} size="lg" footer={order && actions(order)}>
        {order && (
          <div className="space-y-5 text-sm text-gray-700 dark:text-slate-200">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={order.status} />
              <span className="text-xs text-gray-500 dark:text-slate-400">Placed {formatDateTime(order.placedAt)}</span>
              {order.erpOrderId && <Link href={`/sales/invoices?id=${encodeURIComponent(order.erpOrderId)}`} className="text-xs font-semibold text-[#d96f12] dark:text-orange-300 hover:underline">Invoice {order.invoiceNum}</Link>}
            </div>
            {order.problem && <p role="alert" className="flex gap-2 rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 p-3 text-red-700 dark:text-red-300"><AlertTriangle size={16} className="shrink-0 mt-0.5" />{order.problem}</p>}
            {order.syncError && <p className="rounded-xl border border-amber-200 dark:border-amber-500/20 bg-amber-50 dark:bg-amber-500/10 p-3 text-amber-800 dark:text-amber-200">The website has not heard this status yet. The ERP keeps trying. ({order.syncError})</p>}
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <h3 className="font-semibold mb-1">Deliver to</h3>
                <p>{order.address?.name || order.customerName}</p>
                <p>{[order.address?.addressLine1, order.address?.addressLine2].filter(Boolean).join(", ")}</p>
                <p>{[order.address?.city, order.address?.state, order.address?.pincode].filter(Boolean).join(", ")}</p>
                <p>{order.address?.phone || order.customerPhone}</p>
              </div>
              <div>
                <h3 className="font-semibold mb-1">Payment and parcel</h3>
                <p>Paid online{order.paymentRef ? `: ${order.paymentRef}` : ""}</p>
                {order.courierName && <p>Courier: {order.courierName}</p>}
                {order.trackingNumber && <p>Tracking number: {order.trackingNumber}</p>}
                {order.shippedAt && <p>Shipped {formatDateTime(order.shippedAt)}</p>}
                {order.deliveredAt && <p>Delivered {formatDateTime(order.deliveredAt)}</p>}
                {order.cancelledAt && <p>Cancelled {formatDateTime(order.cancelledAt)}</p>}
              </div>
            </div>
            <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-white/10">
              <table className="w-full">
                <thead className="bg-gray-50 dark:bg-white/5 text-left text-xs text-gray-500 dark:text-slate-400"><tr><th className="px-3 py-2">Item</th><th className="px-3 py-2 text-right">Qty</th><th className="px-3 py-2 text-right">Price</th><th className="px-3 py-2 text-right">Total</th></tr></thead>
                <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                  {order.items.map((i) => (
                    <tr key={i.id}>
                      <td className="px-3 py-2">{i.name}<p className={clsx("text-xs", i.productId ? "text-gray-500 dark:text-slate-400" : "text-red-600 dark:text-red-400")}>{i.sku || "No SKU"}</p></td>
                      <td className="px-3 py-2 text-right tabular-nums">{i.quantity}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{rupees(i.unitPrice)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{rupees(i.unitPrice * i.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="ml-auto max-w-xs space-y-1 tabular-nums">
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{rupees(order.subtotal)}</dd></div>
              {order.discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>−{rupees(order.discount)}</dd></div>}
              <div className="flex justify-between"><dt>Delivery</dt><dd>{rupees(order.deliveryFee)}</dd></div>
              <div className="flex justify-between border-t border-gray-200 dark:border-white/10 pt-1 font-bold"><dt>Paid (incl. GST)</dt><dd>{rupees(order.total)}</dd></div>
            </dl>
            {order.notes && <p className="rounded-xl bg-gray-50 dark:bg-white/5 p-3"><b>Customer note:</b> {order.notes}</p>}
          </div>
        )}
      </Modal>

      <Modal isOpen={!!order && dialog === "ship"} onClose={closeDialog} title="Ship order" footer={<>
        <button type="button" className={plain} disabled={busy} onClick={closeDialog}>Back</button>
        <button type="button" className={primary} disabled={busy || accounts.length === 0 || !parcel.accountId} onClick={() => order && run(() => onlineOrdersApi.ship(order.id, parcel), `${order.orderNumber} is shipped and its invoice is made`)}><Truck size={15} /> {busy ? "Shipping..." : "Ship and make invoice"}</button>
      </>}>
        <div className="space-y-4 text-sm text-gray-700 dark:text-slate-200">
          <p>This makes the invoice for {rupees(order?.total || 0)}, takes the goods out of HQ stock and tells the customer&apos;s order page that it is shipped.</p>
          <label className="block">Courier (optional)<input className={clsx(field, "mt-1")} maxLength={80} value={parcel.courierName} onChange={(e) => setParcel({ ...parcel, courierName: e.target.value })} /></label>
          <label className="block">Tracking number (optional)<input className={clsx(field, "mt-1")} maxLength={80} value={parcel.trackingNumber} onChange={(e) => setParcel({ ...parcel, trackingNumber: e.target.value })} /></label>
          {accounts.length === 0
            ? <p role="alert" className="rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 p-3 text-red-700 dark:text-red-300">Add a bank account for HQ first. The online payment is posted to it.</p>
            : <label className="block">Online payment goes to<select className={clsx(field, "mt-1")} value={parcel.accountId} onChange={(e) => setParcel({ ...parcel, accountId: e.target.value })}><option value="">Choose a bank account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
        </div>
      </Modal>

      <Modal isOpen={!!order && dialog === "cancel"} onClose={closeDialog} title="Cancel and refund" footer={<>
        <button type="button" className={plain} disabled={busy} onClick={closeDialog}>Keep the order</button>
        <button type="button" className={danger} disabled={busy} onClick={() => order && run(() => onlineOrdersApi.cancel(order.id), `${order.orderNumber} is cancelled and refunded`)}><Ban size={15} /> {busy ? "Cancelling..." : "Cancel and refund"}</button>
      </>}>
        <p className="text-sm text-gray-700 dark:text-slate-200">The customer gets {rupees(order?.total || 0)} back through Razorpay and the stock is free again. This can&apos;t be undone.</p>
      </Modal>
    </div>
  );
}
