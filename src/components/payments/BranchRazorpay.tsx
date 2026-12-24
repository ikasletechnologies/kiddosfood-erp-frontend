"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import toast from "react-hot-toast";
import { BranchRazorpayRow, errorText, onlinePaymentsApi } from "@/lib/online-payment";

const field = "mt-1 w-full rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#13151f] px-3 py-2 text-sm text-gray-800 dark:text-white outline-none focus:border-[#f58220]";
const button = "rounded-lg border border-gray-200 dark:border-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-gray-50 dark:hover:bg-white/5 disabled:opacity-50";

function KeysForm({ row, onDone, onCancel }: { row: BranchRazorpayRow; onDone: () => void; onCancel: () => void }) {
  const [form, setForm] = useState({ keyId: row.keyId || "", keySecret: "", webhookSecret: "" });
  const [saving, setSaving] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try { await onlinePaymentsApi.connectBranch({ franchiseId: row.franchiseId, ...form }); toast.success("Razorpay connected"); onDone(); }
    catch (err) { toast.error(errorText(err, "Could not connect Razorpay"), { duration: 8000 }); } finally { setSaving(false); }
  };
  const input = (key: keyof typeof form, label: string, secret: boolean, required: boolean, hint?: string) => (
    <div>
      <label htmlFor={`${key}-${row.franchiseId}`} className="text-xs font-medium text-gray-600 dark:text-slate-300">{label}</label>
      <input id={`${key}-${row.franchiseId}`} type={secret ? "password" : "text"} autoComplete={secret ? "new-password" : "off"} spellCheck={false} required={required}
        value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} placeholder={hint} className={field} />
    </div>
  );
  return (
    <form onSubmit={save} className="mt-3 space-y-3">
      {input("keyId", "Key ID", false, true, "rzp_live_…")}
      {input("keySecret", "Key secret", true, true)}
      {input("webhookSecret", "Webhook secret (optional)", true, false, row.webhook ? "Saved. Leave empty to keep it" : undefined)}
      <p className="text-xs text-gray-500 dark:text-slate-400">Use this branch&apos;s own Razorpay account. The secrets are stored locked and are never shown again.</p>
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="rounded-lg bg-[#f58220] hover:bg-[#e8740e] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Checking…" : "Connect"}</button>
        <button type="button" className={button} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/** Each branch's own Razorpay, so its customers' money goes to its own bank. HQ sees every branch, a branch only itself. */
export function BranchRazorpay({ hq, onChanged }: { hq: boolean; onChanged?: () => void }) {
  const [rows, setRows] = useState<BranchRazorpayRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const { data } = await onlinePaymentsApi.branches(); setRows(Array.isArray(data) ? data : []); setFailed(false); } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const changed = () => { setEditing(null); void load(); onChanged?.(); };
  const disconnect = async (row: BranchRazorpayRow) => {
    if (!window.confirm(`Stop online payments for ${row.name}? Its customers can then pay only by cash or credit.`)) return;
    setBusy(true);
    try { await onlinePaymentsApi.disconnectBranch(row.franchiseId); toast.success("Razorpay disconnected"); changed(); }
    catch (err) { toast.error(errorText(err, "Could not disconnect")); } finally { setBusy(false); }
  };
  if (rows && !rows.length) return null;
  return (
    <section aria-label={hq ? "Branch Razorpay" : "Online (Razorpay)"} className="min-w-0 rounded-xl border border-gray-200 dark:border-white/5 bg-white dark:bg-card p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{hq ? "Branch Razorpay" : "Online (Razorpay)"}</h2>
      <p className="text-xs text-gray-500 dark:text-slate-400">{hq ? "A branch's customers pay into that branch's own bank. Orders to HQ are still paid to HQ." : "Your customers' online payments go to your own bank."}</p>
      {failed && <p role="alert" className="mt-3 text-sm text-rose-700 dark:text-rose-300">This could not be loaded. <button type="button" className="font-semibold underline" onClick={load}>Try again</button></p>}
      <ul className="mt-2 divide-y divide-gray-100 dark:divide-white/5">
        {(rows || []).map(row => (
          <li key={row.franchiseId} className="py-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-40">
                <p className="text-sm font-semibold text-gray-900 dark:text-white">{row.name}</p>
                {row.connected && <p className="break-all text-xs text-gray-500 dark:text-slate-400">{row.keyId}{!row.webhook && " · no webhook, checked every few minutes"}</p>}
              </div>
              <span className={clsx("rounded-full px-2.5 py-0.5 text-xs font-semibold", !row.connected ? "bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-slate-300"
                : row.mode === "test" ? "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300")}>
                {!row.connected ? "Not connected" : row.mode === "test" ? "TEST" : "Live"}
              </span>
              {editing !== row.franchiseId && <button type="button" className={button} onClick={() => setEditing(row.franchiseId)}>{row.connected ? "Change keys" : "Connect"}</button>}
              {row.connected && <button type="button" disabled={busy} className={clsx(button, "text-rose-700 dark:text-rose-300")} onClick={() => disconnect(row)}>Disconnect</button>}
            </div>
            {editing === row.franchiseId && <KeysForm row={row} onDone={changed} onCancel={() => setEditing(null)} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
