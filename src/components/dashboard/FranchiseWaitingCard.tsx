"use client";

import Link from "next/link";
import { ArrowRight, ClipboardList } from "lucide-react";
import { useFranchiseWaiting, WaitingItem } from "@/lib/use-franchise-waiting";
import { formatCurrency, formatDateTime } from "@/lib/utils";

const linkOf = (w: WaitingItem) => w.kind === "PAYMENT" ? `/franchise-orders?search=${encodeURIComponent(w.number)}` : `${w.kind === "REQUEST" ? "/franchise/requests" : "/franchise-orders"}?id=${w.id}`;
const summaryOf = (w: WaitingItem) =>
  w.kind === "PAYMENT" ? `Paid ${formatCurrency(w.amount || 0)}, confirm receipt` : w.items.length ? `${w.items[0].name} × ${w.items[0].quantity}${w.items.length > 1 ? ` (+${w.items.length - 1} more)` : ""}` : "";

/** Product requests, orders and payments from the franchises that wait for HQ. Hidden when there are none. */
export default function FranchiseWaitingCard() {
  const { requests, orders, payments, latest } = useFranchiseWaiting(true);
  if (!requests && !orders && !payments) return null;

  const counts = [
    { label: "Product Requests", count: requests, href: "/franchise/requests" },
    { label: "Franchise Orders", count: orders, href: "/franchise-orders" },
    { label: "Payments to confirm", count: payments, href: "/franchise-orders" },
  ].filter((c) => c.count > 0);

  return (
    <section aria-label="Waiting for HQ" className="rounded-2xl border border-orange-200 bg-orange-50/60 p-4 shadow-sm dark:border-orange-900/40 dark:bg-orange-950/20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <ClipboardList size={16} className="text-[#F58220]" /> Franchises waiting for HQ
        </h2>
        <div className="flex flex-wrap gap-2">
          {counts.map((c) => (
            <Link key={c.label} href={c.href} className="flex items-center gap-1.5 rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#F58220] dark:border-white/10 dark:bg-[#12141c] dark:text-slate-200">
              {c.label}
              <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#F58220] px-1 text-[10px] font-bold text-white">{c.count}</span>
            </Link>
          ))}
        </div>
      </div>
      <ul className="mt-3 divide-y divide-orange-100 dark:divide-white/5">
        {latest.map((w) => (
          <li key={`${w.kind}-${w.id}`}>
            <Link href={linkOf(w)} className="group flex items-center justify-between gap-3 py-2 text-xs">
              <span className="min-w-0">
                <span className="block truncate font-semibold text-slate-900 dark:text-white">{w.franchise}</span>
                <span className="block truncate text-slate-500 dark:text-slate-400">{[summaryOf(w), w.number].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-slate-500 dark:text-slate-400">
                {formatDateTime(w.createdAt)} <ArrowRight size={13} className="text-[#F58220] transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
