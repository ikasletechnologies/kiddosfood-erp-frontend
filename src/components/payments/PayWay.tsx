"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { Banknote, Copy, Globe, Link2, Loader2, MessageCircle } from "lucide-react";
import toast from "react-hot-toast";
import { errorText, notBooked, onlinePaymentsApi, OnlineConfig, OnlinePayment, payOnline, PaymentCancelled, PayWay, useOnlineConfig } from "@/lib/online-payment";

const WAYS: Array<{ value: PayWay; label: string; icon: typeof Banknote; on: string }> = [
  { value: "CASH", label: "Cash", icon: Banknote, on: "bg-emerald-600 border-emerald-600" },
  { value: "ONLINE", label: "Online", icon: Globe, on: "bg-blue-600 border-blue-600" },
];

/** How money is taken. */
export function PayWayPicker({ value, onChange, online }: { value: PayWay; onChange: (way: PayWay) => void; online: boolean }) {
  return (
    <div role="group" aria-label="Payment mode" className="grid grid-cols-2 gap-2">
      {WAYS.filter(w => online || w.value === "CASH").map(({ value: way, label, icon: Icon, on }) => (
        <button key={way} type="button" aria-pressed={value === way} onClick={() => onChange(way)}
          className={clsx("flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-semibold transition-colors", !online && "col-span-2",
            value === way ? `${on} text-white` : "bg-white dark:bg-white/5 text-gray-600 dark:text-slate-300 border-gray-200 dark:border-white/10 hover:border-gray-300")}>
          <Icon size={16} /> {label}
        </button>
      ))}
    </div>
  );
}

export function OnlineNotice({ config, text }: { config: OnlineConfig | null; text?: string }) {
  if (config && !config.enabled) {
    return <p role="alert" className="text-xs rounded-lg px-3 py-2 bg-amber-50 dark:bg-amber-500/10 text-amber-900 dark:text-amber-300">{config.branch ? "Online payment is not set up yet. Connect your own Razorpay in Accounts > Cash & Online." : "Online payment is not set up yet. Add the Razorpay keys on the server."}</p>;
  }
  return (
    <p className="text-xs text-gray-500 dark:text-slate-400">
      {config?.mode === "test" && <b className="mr-1 rounded bg-amber-100 dark:bg-amber-500/20 px-1.5 py-0.5 text-amber-900 dark:text-amber-300">TEST</b>}
      {text}
    </p>
  );
}

type Account = { id: string; name: string; type: string; balance?: number; status?: string };
export const wayOfAccount = (account?: { type?: string } | null): PayWay => (account?.type === "CASH" || !account ? "CASH" : "ONLINE");

/** Where HQ or a branch pays from. The payment mode follows the account. */
export function PayFrom({ accounts, accountId, onChange, need = 0, reference, onReference }: {
  accounts: Account[]; accountId: string; onChange: (accountId: string, way: PayWay) => void; need?: number;
  reference?: string; onReference?: (value: string) => void;
}) {
  const open = accounts.filter(a => !a.status || a.status === "ACTIVE");
  const chosen = open.find(a => a.id === accountId);
  const first = open[0];
  useEffect(() => { if (!chosen && first) onChange(first.id, wayOfAccount(first)); }, [chosen, first, onChange]);
  return (
    <div className="space-y-2">
      <div role="group" aria-label="Paid from" className={clsx("grid gap-2", open.length > 1 && "sm:grid-cols-2")}>
        {open.map(a => {
          const short = need > 0 && Number(a.balance || 0) < need;
          return (
            <button key={a.id} type="button" aria-pressed={a.id === accountId} onClick={() => onChange(a.id, wayOfAccount(a))}
              className={clsx("flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors",
                a.id === accountId ? "border-[#f58220] bg-orange-50 dark:bg-orange-500/10" : "border-gray-200 dark:border-white/10 hover:border-gray-300")}>
              <span className="text-sm font-semibold text-gray-800 dark:text-white">{a.name}</span>
              <span className={clsx("text-xs font-semibold text-right", short ? "text-rose-600 dark:text-rose-400" : "text-gray-600 dark:text-slate-300")}>
                ₹{Number(a.balance || 0).toLocaleString("en-IN")}{short && <span className="block font-medium">Not enough</span>}
              </span>
            </button>
          );
        })}
      </div>
      {!open.length && <p className="text-xs text-gray-500 dark:text-slate-400">Loading accounts…</p>}
      {onReference && wayOfAccount(chosen) === "ONLINE" && (
        <input aria-label="Bank reference (UTR)" value={reference || ""} onChange={e => onReference(e.target.value)} placeholder="Bank reference (UTR)"
          className="w-full rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#13151f] px-3 py-2 text-sm text-gray-800 dark:text-white outline-none focus:border-[#f58220]" />
      )}
    </div>
  );
}

/** Collects an invoice's due through Razorpay: here and now, or by a link sent to the customer. */
export function CollectOnline({ invoiceId, amount, disabled, prefill, onDone }: {
  invoiceId?: string | null; amount: number; disabled?: boolean; prefill?: { name?: string; contact?: string }; onDone: (payment: OnlinePayment) => void;
}) {
  const config = useOnlineConfig(true);
  const [busy, setBusy] = useState<"now" | "link" | "check" | null>(null);
  const [link, setLink] = useState<OnlinePayment | null>(null);
  useEffect(() => setLink(null), [invoiceId, amount]);

  const finish = (p: OnlinePayment) => {
    const stuck = notBooked(p);
    if (stuck) toast.error(stuck, { duration: 15000 }); else toast.success(`₹${p.amount} received online`);
    onDone(p);
  };
  const run = async (what: "now" | "link" | "check", work: () => Promise<void>) => {
    setBusy(what);
    try { await work(); } catch (e) { if (e instanceof PaymentCancelled) toast(e.message); else toast.error(errorText(e, "Online payment failed"), { duration: 8000 }); } finally { setBusy(null); }
  };
  const blocked = disabled || !!busy || !invoiceId || !(amount > 0) || !config?.enabled;
  const body = { purpose: "INVOICE", invoiceId, amount };
  const button = "inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50";
  return (
    <div className="space-y-2">
      <OnlineNotice config={config} text="The payment is recorded only after Razorpay confirms it." />
      {link?.paymentLinkUrl ? (
        <div className="space-y-2 rounded-xl border border-gray-200 dark:border-white/10 p-3">
          <p className="break-all text-sm text-gray-800 dark:text-white">{link.paymentLinkUrl}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={clsx(button, "border border-gray-200 dark:border-white/10")} onClick={() => navigator.clipboard.writeText(link.paymentLinkUrl!).then(() => toast.success("Link copied"), () => toast.error("Could not copy the link"))}><Copy size={14} /> Copy</button>
            <a className={clsx(button, "bg-emerald-600 text-white")} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Please pay ₹${link.amount} for ${link.description}: ${link.paymentLinkUrl}`)}`}><MessageCircle size={14} /> WhatsApp</a>
            <button type="button" disabled={!!busy} className={clsx(button, "border border-gray-200 dark:border-white/10")} onClick={() => run("check", async () => {
              const now: OnlinePayment = (await onlinePaymentsApi.refresh(link.id)).data;
              if (now.status === "CREATED") toast("Not paid yet"); else finish(now);
            })}>{busy === "check" && <Loader2 size={14} className="animate-spin" />} Check if paid</button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button type="button" disabled={blocked} className={clsx(button, "bg-blue-600 text-white")} onClick={() => run("now", async () => finish(await payOnline(body, prefill)))}>
            {busy === "now" ? <Loader2 size={14} className="animate-spin" /> : <Globe size={14} />} Collect now
          </button>
          <button type="button" disabled={blocked} className={clsx(button, "border border-blue-600 text-blue-700 dark:text-blue-300")} onClick={() => run("link", async () => setLink((await onlinePaymentsApi.start({ ...body, asLink: true })).data))}>
            {busy === "link" ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />} Payment link
          </button>
        </div>
      )}
    </div>
  );
}
