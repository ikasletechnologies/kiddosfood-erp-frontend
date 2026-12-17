"use client";

import { useState, useEffect, useCallback } from "react";
import { RotateCcw } from "lucide-react";
import { clsx } from "clsx";
import { salesApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const RETURN_CONDITIONS = ["GOOD", "DAMAGED", "EXPIRED", "REJECTED", "QUARANTINE"];

export function PendingReturns({
  onReceived,
  showToast,
  refreshKey = 0,
}: {
  onReceived?: () => void;
  showToast: (msg: string, type?: any) => void;
  refreshKey?: number;
}) {
  const { user } = useAuth();
  const rawRole = String((user as any)?.role?.name ?? user?.role ?? "").toUpperCase();
  const isSuperAdmin = rawRole === "SUPER_ADMIN";
  const isFranchiseUser = !isSuperAdmin && (rawRole === "FRANCHISE_ADMIN" || Boolean(user?.franchiseId));

  const [pendingReturns, setPendingReturns] = useState<any[]>([]);
  const [conditionsByItem, setConditionsByItem] = useState<Record<string, string>>({});
  const [receivingId, setReceivingId] = useState<string | null>(null);

  const loadPendingReturns = useCallback(async () => {
    try {
      const res = await salesApi.getDeliveryChallanReturns();
      const raw = (res as any)?.data;
      const list = Array.isArray(raw) ? raw : raw?.data || [];
      setPendingReturns(list.filter((r: any) => r.status === "PENDING"));
    } catch {
      setPendingReturns([]);
    }
  }, []);

  useEffect(() => {
    loadPendingReturns();
  }, [loadPendingReturns, refreshKey]);

  const canReceive = (ret: any) => {
    if (isSuperAdmin) return true;
    if (isFranchiseUser) {
      return Boolean(user?.franchiseId && ret.challan?.sourceFranchiseId === user.franchiseId);
    }
    return true;
  };

  const handleReceive = async (ret: any) => {
    const itemConditions = (ret.items || []).map((ri: any) => ({
      returnItemId: ri.id,
      condition: conditionsByItem[ri.id] || "GOOD",
    }));

    setReceivingId(ret.id);
    try {
      await salesApi.receiveDeliveryChallanReturn(ret.id, itemConditions);
      showToast(`Return ${ret.returnNumber} received`, "success");
      await loadPendingReturns();
      onReceived?.();
    } catch (e: any) {
      showToast(e?.response?.data?.error || e?.response?.data?.message || "Failed to receive return", "error");
    } finally {
      setReceivingId(null);
    }
  };

  if (pendingReturns.length === 0) return null;

  return (
    <div className="bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 rounded-2xl p-4 space-y-3 shadow-2xs">
      <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
        <RotateCcw className="h-4 w-4 shrink-0" />
        <h2 className="text-xs sm:text-sm font-bold">
          Pending Delivery Challan Returns ({pendingReturns.length})
        </h2>
      </div>

      <div className="space-y-2.5">
        {pendingReturns.map((ret: any) => {
          const senderAllowed = canReceive(ret);
          const challanNo = ret.challan?.challanNumber || ret.challan?.challanNo || "—";
          return (
            <div
              key={ret.id}
              className="bg-white dark:bg-card border border-amber-200/70 dark:border-white/10 rounded-xl p-3 flex flex-col gap-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-gray-900 dark:text-white">{ret.returnNumber}</span>
                  <span className="text-gray-400">·</span>
                  <span className="text-gray-600 dark:text-slate-300">
                    Challan <span className="font-mono font-semibold">{challanNo}</span>
                  </span>
                </div>

                {senderAllowed ? (
                  <button
                    type="button"
                    disabled={receivingId === ret.id}
                    onClick={() => handleReceive(ret)}
                    className={clsx(
                      "px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors disabled:opacity-50"
                    )}
                  >
                    {receivingId === ret.id ? "Receiving..." : "Receive"}
                  </button>
                ) : (
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                    Waiting for the sender to receive it
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                {(ret.items || []).map((ri: any) => {
                  const name = ri.productName || ri.challanItem?.productName || "Item";
                  const cond = conditionsByItem[ri.id] || "GOOD";
                  return (
                    <div
                      key={ri.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs bg-gray-50 dark:bg-white/[0.02] rounded-lg px-2.5 py-1.5"
                    >
                      <span className="text-gray-700 dark:text-slate-200 font-medium">
                        {name} × {ri.quantity}
                      </span>
                      {senderAllowed && (
                        <select
                          aria-label={`Condition for ${name}`}
                          value={cond}
                          onChange={(e) =>
                            setConditionsByItem((prev) => ({ ...prev, [ri.id]: e.target.value }))
                          }
                          className="border border-gray-300 dark:border-white/10 rounded-lg px-2 py-1 text-xs bg-white dark:bg-[#13151f] text-gray-800 dark:text-white outline-none focus:border-orange-400"
                        >
                          {RETURN_CONDITIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
