"use client";

import { ReactNode } from "react";
import { CheckCircle2, AlertTriangle, Clock, LucideIcon, Package, PackageCheck, PackageX, Send, Truck } from "lucide-react";
import { clsx } from "clsx";

export type StockFilter = "ALL" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" | "RESERVED" | "IN_TRANSIT" | "PENDING_DEMAND" | "APPROVED";

export type StockCounts = { all: number; inStock: number; low: number; out: number };

const CARD_COLOURS = {
  slate: { icon: "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300", on: "border-slate-500 ring-slate-500" },
  emerald: { icon: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400", on: "border-emerald-500 ring-emerald-500" },
  amber: { icon: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400", on: "border-amber-500 ring-amber-500" },
  rose: { icon: "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400", on: "border-rose-500 ring-rose-500" },
};

/** The numbers at the top of Finished Goods. Each one is also the filter for the list below. */
export default function FinishedGoodsSummary({ filter, onFilter, counts, threshold, loading, hqStock, reserved, inTransit, pending, approved }: {
  filter: StockFilter;
  onFilter: (filter: StockFilter) => void;
  counts: StockCounts;
  /** Null until the low stock setting is loaded; low and in stock are unknown until then. */
  threshold: number | null;
  loading: boolean;
  hqStock: ReactNode;
  reserved: ReactNode;
  inTransit: ReactNode;
  pending: ReactNode;
  approved: ReactNode;
}) {
  const ready = threshold !== null;
  const cards: Array<{ id: StockFilter; label: string; count: number | null; note: ReactNode; icon: LucideIcon; colour: keyof typeof CARD_COLOURS }> = [
    { id: "ALL", label: "All Products", count: counts.all, note: <>{hqStock} in HQ</>, icon: Package, colour: "slate" },
    { id: "IN_STOCK", label: "In Stock", count: ready ? counts.inStock : null, note: "Enough to sell", icon: PackageCheck, colour: "emerald" },
    { id: "LOW_STOCK", label: "Low Stock", count: ready ? counts.low : null, note: ready ? `Low Stock Alert: ≤ ${threshold} PC` : "Loading stock setting...", icon: AlertTriangle, colour: "amber" },
    { id: "OUT_OF_STOCK", label: "Out of Stock", count: counts.out, note: "Nothing left in HQ", icon: PackageX, colour: "rose" },
  ];
  const orders: Array<{ id: StockFilter; label: string; value: ReactNode; icon: LucideIcon }> = [
    { id: "PENDING_DEMAND", label: "Waiting for approval", value: pending, icon: Send },
    { id: "APPROVED", label: "Approved", value: approved, icon: CheckCircle2 },
    { id: "RESERVED", label: "Reserved", value: reserved, icon: Clock },
    { id: "IN_TRANSIT", label: "On the way", value: inTransit, icon: Truck },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map(({ id, label, count, note, icon: Icon, colour }) => {
          const on = filter === id;
          return (
            <button
              key={id}
              type="button"
              aria-label={label}
              aria-describedby={`stock-card-${id}`}
              aria-pressed={on}
              disabled={count === null}
              onClick={() => onFilter(id)}
              className={clsx(
                "flex items-center gap-3 rounded-2xl border bg-white p-3.5 sm:p-4 text-left transition-colors dark:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-default",
                on ? clsx("ring-1", CARD_COLOURS[colour].on) : "border-slate-200 hover:border-slate-400 dark:border-white/10 dark:hover:border-white/30"
              )}
            >
              <span className={clsx("hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", CARD_COLOURS[colour].icon)}><Icon size={21} aria-hidden="true" /></span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-600 dark:text-slate-300">{label}</span>
                <span id={`stock-card-${id}`} className="block">
                  <span className="block text-2xl font-bold leading-tight tabular-nums text-slate-900 dark:text-white">{count === null || (loading && !counts.all) ? "—" : count}</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">{note}</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div role="group" aria-label="Branch orders" className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm font-medium text-slate-500 dark:text-slate-400">Branch orders</span>
        {orders.map(({ id, label, value, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => onFilter(filter === id ? "ALL" : id)}
            className={clsx(
              "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500",
              filter === id
                ? "border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-300"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-white/10 dark:bg-card dark:text-slate-300"
            )}
          >
            <Icon size={14} aria-hidden="true" /> {label}: <strong className="tabular-nums">{value}</strong>
          </button>
        ))}
      </div>
    </div>
  );
}
