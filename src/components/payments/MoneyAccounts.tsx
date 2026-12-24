"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Banknote, Globe, RefreshCw } from "lucide-react";
import toast from "react-hot-toast";
import { accountsApi } from "@/lib/api";
import { errorText, useOnlineConfig } from "@/lib/online-payment";
import { BranchRazorpay } from "./BranchRazorpay";
import { OnlinePaymentsList } from "./OnlinePaymentsList";

interface MoneyAccount { id: string; name: string; type: string; balance: number; operation: "CASH" | "ONLINE" | null; hasHistory?: boolean }

const rupees = (n: number) => `₹${(Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const MAX_OPENING = 1_000_000_000_000; // the server's own limit
const card = "min-w-0 rounded-xl border border-gray-200 dark:border-white/5 bg-white dark:bg-card p-4 sm:p-5";

function OpeningCash({ account, onSaved }: { account: MoneyAccount; onSaved: () => void }) {
  const [value, setValue] = useState(account.balance ? String(account.balance) : "");
  const [saving, setSaving] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const balance = Number(value);
    if (value === "" || !Number.isFinite(balance) || balance < 0 || balance > MAX_OPENING) { toast.error("Enter the cash in hand"); return; }
    setSaving(true);
    try { await accountsApi.update(account.id, { balance }); toast.success("Opening cash saved"); onSaved(); }
    catch (err) { toast.error(errorText(err, "Could not save the opening cash")); } finally { setSaving(false); }
  };
  return (
    <form onSubmit={save} className="mt-4 border-t border-gray-100 dark:border-white/5 pt-3">
      <label htmlFor={`opening-${account.id}`} className="text-xs font-medium text-gray-600 dark:text-slate-300">Opening cash (cash in hand now)</label>
      <div className="mt-1 flex gap-2">
        <input id={`opening-${account.id}`} type="number" min={0} step="any" value={value} onChange={e => setValue(e.target.value)} placeholder="0"
          className="min-w-0 flex-1 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#13151f] px-3 py-2 text-sm text-gray-800 dark:text-white outline-none focus:border-[#f58220]" />
        <button type="submit" disabled={saving} className="rounded-lg bg-[#f58220] hover:bg-[#e8740e] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Saving…" : "Save"}</button>
      </div>
      <p className="mt-1 text-xs text-gray-500 dark:text-slate-400">Can be set only before the first cash entry.</p>
    </form>
  );
}

function RazorpayStatus() {
  const config = useOnlineConfig();
  if (!config) return null;
  const [text, tone] = !config.enabled ? ["Razorpay is not connected. Add its keys on the server.", "text-amber-800 dark:text-amber-300"]
    : config.mode === "test" ? ["Razorpay TEST mode: no real money moves.", "text-amber-800 dark:text-amber-300"]
    : ["Razorpay is live.", "text-emerald-700 dark:text-emerald-400"];
  return (
    <div className="mt-4 border-t border-gray-100 dark:border-white/5 pt-3 text-xs">
      <p className={clsx("font-semibold", tone)}>{text}</p>
      {config.enabled && !config.webhook && <p className="mt-1 text-gray-500 dark:text-slate-400">The webhook is not set. Payments are still checked every few minutes.</p>}
    </div>
  );
}

/** The only places money is kept: Cash and Online (Razorpay), each owner its own. */
export function MoneyAccounts({ hq }: { hq: boolean }) {
  const [accounts, setAccounts] = useState<MoneyAccount[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const load = useCallback(async () => {
    setState("loading");
    try { const res = await accountsApi.getAll(); setAccounts(Array.isArray(res.data) ? res.data : []); setState("ready"); }
    catch { setState("failed"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const main = accounts.filter(a => a.operation).sort((a, b) => (a.operation === "CASH" ? -1 : 1) - (b.operation === "CASH" ? -1 : 1));
  const old = accounts.filter(a => !a.operation);
  return (
    <div className="p-4 sm:p-6 space-y-5 text-gray-800 dark:text-slate-100">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Cash & Online</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">{hq ? "Cash in hand and money received through Razorpay. Credit is not an account: it stays as balance due." : "Cash in hand and money your customers paid online. Credit is not an account: it stays as balance due."}</p>
        </div>
        <button type="button" onClick={load} disabled={state === "loading"} aria-label="Refresh" className="rounded-lg border border-gray-200 dark:border-white/10 p-2 text-gray-500 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-white/5">
          <RefreshCw size={16} className={clsx(state === "loading" && "animate-spin")} />
        </button>
      </div>

      {state === "failed" && <p role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">The accounts could not be loaded. Press refresh to try again.</p>}
      {state === "loading" && !accounts.length && <p className="py-10 text-center text-sm text-gray-500 dark:text-slate-400">Loading…</p>}

      {!!main.length && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {main.map(a => (
            <section key={a.id} aria-label={a.name} className={card}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-2 text-sm font-semibold text-gray-600 dark:text-slate-300">{a.operation === "CASH" ? <Banknote size={18} className="text-emerald-600" /> : <Globe size={18} className="text-blue-600" />} {a.name}</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">{rupees(a.balance)}</p>
                </div>
                {hq && <Link href={`/banking/accounts/${a.id}`} className="text-sm font-semibold text-[#c25e0a] dark:text-orange-400 hover:underline">Transactions</Link>}
              </div>
              {a.operation === "CASH" && !a.hasHistory && <OpeningCash key={a.balance} account={a} onSaved={load} />}
              {a.operation === "ONLINE" && hq && <RazorpayStatus />}
            </section>
          ))}
        </div>
      )}

      {!!old.length && (
        <section aria-label="Old accounts" className={card}>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Old accounts</h2>
          <p className="text-xs text-gray-500 dark:text-slate-400">Not used for new entries. They disappear from here once closed.</p>
          <ul className="mt-2 divide-y divide-gray-100 dark:divide-white/5 text-sm">
            {old.map(a => <li key={a.id} className="flex justify-between gap-3 py-2"><span>{a.name}</span><span className="tabular-nums font-semibold">{rupees(a.balance)}</span></li>)}
          </ul>
        </section>
      )}

      <BranchRazorpay hq={hq} onChanged={load} />

      <OnlinePaymentsList hq={hq} onChanged={load} />
    </div>
  );
}
