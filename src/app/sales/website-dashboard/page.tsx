"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import { ArrowRight, BarChart3, IndianRupee, Package, RefreshCw, ShoppingCart, Users } from "lucide-react";
import { onlineOrdersApi, WebsiteDashboard } from "@/lib/api/online-orders.api";
import { WEBSITE_ORDER_ARRIVED } from "@/lib/use-unseen-website-orders";
import { formatDateTime } from "@/lib/utils";

const REFRESH_MS = 60_000;
const rupees = (n: number | string) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const card = "bg-white dark:bg-card border border-gray-200 dark:border-white/5 rounded-xl shadow-2xs";
const muted = "text-gray-500 dark:text-slate-400";

const STATUS: Record<string, { label: string; bar: string }> = {
  PENDING: { label: "Pending", bar: "bg-amber-400" },
  CONFIRMED: { label: "Confirmed", bar: "bg-sky-500" },
  PROCESSING: { label: "Packed", bar: "bg-violet-500" },
  SHIPPED: { label: "Shipped", bar: "bg-indigo-500" },
  DELIVERED: { label: "Delivered", bar: "bg-emerald-500" },
  CANCELLED: { label: "Cancelled", bar: "bg-rose-500" },
  REFUNDED: { label: "Refunded", bar: "bg-slate-400" },
};
const statusLabel = (s: string) => STATUS[s]?.label || s;

/** The website's own sales numbers, read through the store link. Nothing is changed from here. */
export default function WebsiteDashboardPage() {
  const [data, setData] = useState<WebsiteDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const latest = useRef(0);

  const load = useCallback(async () => {
    const seq = ++latest.current;
    setLoading(true);
    try {
      const res = await onlineOrdersApi.dashboard();
      if (seq !== latest.current) return;
      setData(res.data);
      setError("");
    } catch (e: any) {
      if (seq === latest.current) setError(e?.response?.data?.error || "The website dashboard could not be loaded.");
    } finally {
      if (seq === latest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    window.addEventListener(WEBSITE_ORDER_ARRIVED, load);
    return () => {
      clearInterval(timer);
      window.removeEventListener(WEBSITE_ORDER_ARRIVED, load);
    };
  }, [load]);

  const s = data?.stats;
  const allOrders = (data?.ordersByStatus || []).reduce((sum, o) => sum + o.count, 0);
  const tiles = s
    ? [
        { label: "Paid revenue", value: rupees(s.totalRevenue), note: `${rupees(s.monthRevenue)} this month`, icon: IndianRupee },
        { label: "Orders", value: s.totalOrders, note: `${s.monthOrders} this month`, icon: ShoppingCart },
        { label: "Customers", value: s.totalCustomers, note: `${s.newCustomers} new this month`, icon: Users },
        { label: "Products on sale", value: s.totalProducts, note: `${s.lowStockProducts} low on stock`, icon: Package },
      ]
    : [];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-background text-gray-800 dark:text-slate-100 p-3 sm:p-6 space-y-4 w-full min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-orange-50 dark:bg-orange-500/10 flex items-center justify-center"><BarChart3 className="h-5 w-5 text-[#f58220]" /></div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold">Website Dashboard</h1>
            <p className={clsx("text-xs", muted)}>Live numbers from the online store.</p>
          </div>
        </div>
        <button type="button" onClick={load} aria-label="Refresh website dashboard" title="Refresh" className="rounded-lg border border-gray-200 dark:border-white/10 p-2.5 hover:bg-gray-50 dark:hover:bg-white/5">
          <RefreshCw size={15} className={clsx(loading && "animate-spin")} />
        </button>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          <span>{error}{data ? " These are the last numbers received." : ""}</span>
          <button type="button" onClick={load} className="font-semibold underline">Try again</button>
        </div>
      )}

      {!data && !error && <div className={clsx("py-20 text-center text-sm", muted)}>Loading website dashboard...</div>}

      {data && (
        <>
          <section aria-label="Website totals" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {tiles.map(({ label, value, note, icon: Icon }) => (
              <div key={label} className={clsx(card, "p-4")}>
                <div className={clsx("flex items-center justify-between text-xs font-medium", muted)}>{label}<Icon size={16} className="text-[#f58220]" /></div>
                <p className="mt-2 text-xl font-bold tabular-nums">{value}</p>
                <p className={clsx("mt-1 text-xs", muted)}>{note}</p>
              </div>
            ))}
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <section className={clsx(card, "xl:col-span-2 min-w-0")}>
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-white/5">
                <h2 className="text-sm font-bold">Recent orders</h2>
                <Link href="/sales/online-orders" className="inline-flex items-center gap-1 text-xs font-semibold text-[#f58220]">Website Orders <ArrowRight size={14} /></Link>
              </div>
              {data.recentOrders.length === 0 ? (
                <p className={clsx("py-12 text-center text-sm", muted)}>No orders yet</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead className={clsx("text-left text-xs", muted)}>
                      <tr><th className="px-4 py-2 font-medium">Order</th><th className="px-4 py-2 font-medium">Customer</th><th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 font-medium">Placed</th><th className="px-4 py-2 font-medium text-right">Amount</th></tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                      {data.recentOrders.map((o) => (
                        <tr key={o.id}>
                          <td className="px-4 py-2.5 font-semibold whitespace-nowrap">{o.orderNumber}</td>
                          <td className="px-4 py-2.5">{o.customerName}</td>
                          <td className="px-4 py-2.5 whitespace-nowrap">{statusLabel(o.status)}{o.paymentStatus !== "PAID" && o.paymentStatus !== "REFUNDED" ? " (not paid)" : ""}</td>
                          <td className={clsx("px-4 py-2.5 whitespace-nowrap", muted)}>{formatDateTime(o.createdAt)}</td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{rupees(o.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <div className="space-y-4">
              <section className={clsx(card, "p-4")}>
                <h2 className="text-sm font-bold">Orders by status</h2>
                {allOrders === 0 && <p className={clsx("py-6 text-center text-sm", muted)}>No orders yet</p>}
                <ul className="mt-3 space-y-3">
                  {data.ordersByStatus.map(({ status, count }) => (
                    <li key={status}>
                      <div className="flex justify-between text-xs"><span>{statusLabel(status)}</span><span className="font-semibold tabular-nums">{count}</span></div>
                      <div className="mt-1 h-1.5 rounded-full bg-gray-100 dark:bg-white/5 overflow-hidden"><div className={clsx("h-full rounded-full", STATUS[status]?.bar || "bg-slate-400")} style={{ width: `${(count / allOrders) * 100}%` }} /></div>
                    </li>
                  ))}
                </ul>
              </section>
              <section className={clsx(card, "p-4")}>
                <h2 className="text-sm font-bold">Top products</h2>
                {data.topProducts.length === 0 && <p className={clsx("py-6 text-center text-sm", muted)}>No sales yet</p>}
                <ol className="mt-3 space-y-2">
                  {data.topProducts.map((p) => (
                    <li key={p.id} className="flex justify-between gap-3 text-sm"><span className="truncate" title={p.name}>{p.name}</span><span className="shrink-0 font-semibold tabular-nums">{p.totalSold} sold</span></li>
                  ))}
                </ol>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
