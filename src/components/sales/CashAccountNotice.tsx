"use client";

import { useCallback, useEffect, useState } from "react";
import { accountsApi } from "@/lib/api/accounting.api";
import { useToast } from "@/context/ToastContext";

const isActiveCash = (a: any) => a.type === "CASH" && a.isActive !== false && (!a.status || a.status === "ACTIVE");

/** For a branch login about to take cash: without a cash account the server refuses the bill, so it can be added here. */
export default function CashAccountNotice() {
  const { showToast } = useToast();
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await accountsApi.getAll();
      setMissing(Array.isArray(data) && !data.some(isActiveCash));
    } catch {
      setMissing(false); // unknown: the server still checks on save
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const add = async () => {
    setSaving(true);
    try {
      await accountsApi.create({ name: "Cash", type: "CASH", balance: 0 });
      showToast("Cash account added", "success");
      await load();
    } catch (e: any) {
      showToast(e.response?.data?.error || e.response?.data?.message || "Could not add the cash account", "error");
    } finally {
      setSaving(false);
    }
  };

  if (!missing) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">
      <span>Your branch has no cash account, so a cash bill cannot be saved.</span>
      <button type="button" onClick={add} disabled={saving} className="rounded-lg bg-[#f58220] px-3 py-1.5 font-semibold text-white disabled:opacity-60">
        {saving ? "Adding..." : "Add cash account"}
      </button>
    </div>
  );
}
