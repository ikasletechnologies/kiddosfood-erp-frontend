"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import toast from "react-hot-toast";
import { errorText, notBooked, OnlinePayment, onlinePaymentsApi } from "@/lib/online-payment";

const PURPOSE: Record<string, string> = { FRANCHISE_ORDER: "Franchise order", FRANCHISE_DUE: "Franchise balance", COUNTER_BILL: "Counter bill", INVOICE: "Sale invoice" };
const STATUS: Record<OnlinePayment["status"], [string, string]> = {
  CREATED: ["Not paid", "bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-slate-300"],
  PAID: ["Needs attention", "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"],
  POSTED: ["Received", "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"],
  REFUNDED: ["Refunded", "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"],
  CLOSED: ["Closed", "bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-slate-300"],
};
const button = "rounded-lg border border-gray-200 dark:border-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-white/5 disabled:opacity-50";

/** Every Razorpay payment. One that was taken but not saved can be retried or refunded here. */
export function OnlinePaymentsList({ hq, onChanged }: { hq: boolean; onChanged?: () => void }) {
  const [data, setData] = useState<{ items: OnlinePayment[]; total: number; pageSize: number; problems: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setData((await onlinePaymentsApi.list({ page, ...(onlyProblems ? { status: "PROBLEM" } : {}) })).data); setFailed(false); }
    catch { setFailed(true); }
  }, [page, onlyProblems]);
  useEffect(() => { void load(); }, [load]);

  const act = async (id: string, work: () => Promise<{ data: OnlinePayment }>, done: (p: OnlinePayment) => string) => {
    setBusy(id);
    try {
      const now = (await work()).data, stuck = notBooked(now);
      if (stuck) toast.error(stuck, { duration: 10000 }); else toast.success(done(now));
      await load();
      onChanged?.();
    } catch (e) { toast.error(errorText(e, "That did not work")); } finally { setBusy(null); }
  };
  const retry = (p: OnlinePayment) => act(p.id, () => onlinePaymentsApi.refresh(p.id), now => (now.status === "CREATED" ? "Not paid yet" : "Payment saved"));
  const refund = (p: OnlinePayment) => {
    if (window.confirm(`Refund ₹${p.amount} to the payer through Razorpay? This cannot be undone.`)) void act(p.id, () => onlinePaymentsApi.refund(p.id), () => `₹${p.amount} refunded`);
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <section aria-label="Online payments" className="rounded-xl border border-gray-200 dark:border-white/5 bg-white dark:bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-gray-100 dark:border-white/5">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Online Payments</h2>
        {(!!data?.problems || onlyProblems) && (
          <button type="button" aria-pressed={onlyProblems} onClick={() => { setPage(1); setOnlyProblems(v => !v); }} className={clsx(button, "text-rose-700 dark:text-rose-300")}>
            {onlyProblems ? "Show all" : `${data?.problems} need attention`}
          </button>
        )}
      </div>
      {failed ? <p role="alert" className="px-4 py-6 text-sm text-rose-700 dark:text-rose-300">Online payments could not be loaded. <button type="button" className="font-semibold underline" onClick={load}>Try again</button></p>
        : !data ? <p className="px-4 py-6 text-sm text-gray-500 dark:text-slate-400">Loading…</p>
        : !data.items.length ? <p className="px-4 py-6 text-sm text-gray-500 dark:text-slate-400">No online payments yet.</p> : (
        <ul className="divide-y divide-gray-100 dark:divide-white/5">
          {data.items.map(p => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-semibold text-gray-900 dark:text-white">{p.resultNumber || p.description || PURPOSE[p.purpose]}{p.mode === "test" && <span className="ml-2 rounded bg-amber-100 dark:bg-amber-500/20 px-1.5 py-0.5 text-xs text-amber-900 dark:text-amber-300">TEST</span>}</p>
                <p className="text-xs text-gray-500 dark:text-slate-400">{[PURPOSE[p.purpose], new Date(p.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }), p.razorpayPaymentId, p.collectedBy && `to ${p.collectedBy}`].filter(Boolean).join(" · ")}</p>
                {p.status === "PAID" && <p className="text-xs text-rose-700 dark:text-rose-300">{p.problem || "Received, but not saved yet"}</p>}
              </div>
              <span className="font-bold tabular-nums">₹{p.amount.toLocaleString("en-IN")}</span>
              <span className={clsx("rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS[p.status]?.[1])}>{STATUS[p.status]?.[0] || p.status}</span>
              <span className="flex gap-2">
                {(p.status === "PAID" || p.status === "CREATED") && <button type="button" disabled={!!busy} className={button} onClick={() => retry(p)}>{p.status === "PAID" ? "Retry" : "Check"}</button>}
                {(hq || p.collectorId) && (p.status === "PAID" || (p.status === "POSTED" && p.purpose !== "COUNTER_BILL")) && <button type="button" disabled={!!busy} className={clsx(button, "text-rose-700 dark:text-rose-300")} onClick={() => refund(p)}>Refund</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 px-4 py-3 text-xs">
          <button type="button" className={button} disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
          <span>{page} / {pages}</span>
          <button type="button" className={button} disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next</button>
        </div>
      )}
    </section>
  );
}
