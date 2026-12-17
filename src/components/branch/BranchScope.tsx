"use client";

import { ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { Building2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { franchiseApi } from "@/lib/api";
import { reportsApi } from "@/lib/api/accounting.api";
import { ALL, HQ, ScopeKind, defaultScope, getScope, setActiveScope, setScope, subscribeScope } from "@/lib/branch-scope";

type Registration = { franchiseId: string; name: string; gstin: string | null; state: string | null; statutory: boolean; note: string | null };
type Option = { value: string; label: string };

export const isHqUser = (user: any) => String(user?.role?.name || user?.role || "").toUpperCase() === "SUPER_ADMIN";

/**
 * The branch whose purchases are on screen: the login's own, or the one HQ
 * picked. null for HQ's own and for all branches together.
 */
export function usePurchaseBranch(): string | null {
  const { user } = useAuth();
  const scope = useSyncExternalStore(subscribeScope, () => getScope("purchases"), () => HQ);
  if (!isHqUser(user)) return user?.franchiseId || null;
  return scope === HQ || scope === ALL ? null : scope;
}

/**
 * Bar with the branch filter for HQ, above a purchase or report screen. The
 * screen is remounted when the choice changes, so it reloads for that branch.
 * A branch login sees no filter; on GST returns it sees the GSTIN it files under.
 */
export default function BranchScope({ kind, children }: { kind: ScopeKind; children: ReactNode }) {
  const { user } = useAuth();
  const hq = isHqUser(user);
  const scope = useSyncExternalStore(subscribeScope, () => getScope(kind), () => defaultScope(kind));
  const [branches, setBranches] = useState<Option[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);

  // Set before the screen below asks for its data.
  setActiveScope(hq ? kind : null);
  useEffect(() => {
    setActiveScope(hq ? kind : null);
    return () => setActiveScope(null);
  }, [hq, kind]);

  useEffect(() => {
    if (!user) return;
    let live = true;
    if (kind === "gst") {
      reportsApi.getGstRegistrations().then((r) => live && setRegistrations(r.data || [])).catch(() => {});
    } else if (hq) {
      franchiseApi.getAll().then((r) => live && setBranches((r.data || []).filter((f: any) => !f.isHQ && f.status !== "DELETED").map((f: any) => ({ value: f.id, label: f.name })))).catch(() => {});
    }
    return () => { live = false; };
  }, [kind, hq, user]);

  const options: Option[] = kind === "gst"
    ? registrations.map((r) => ({ value: r.franchiseId, label: `${r.name}${r.gstin ? ` – ${r.gstin}` : r.franchiseId === ALL ? " (management only)" : " – no GSTIN"}` }))
    : [{ value: HQ, label: "Head Office" }, ...branches, { value: ALL, label: kind === "purchases" ? "All branches" : "All branches (management only)" }];
  const registration = kind === "gst" ? registrations.find((r) => r.franchiseId === (hq ? scope : user?.franchiseId)) : undefined;

  if (!hq && kind !== "gst") return <>{children}</>;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900 print:hidden">
        <Building2 className="h-4 w-4 text-[#f58220]" aria-hidden />
        {hq ? (
          <label className="flex items-center gap-2 font-semibold text-slate-600 dark:text-slate-300">
            {kind === "gst" ? "GST registration" : "Branch"}
            <select
              value={scope}
              onChange={(e) => setScope(kind, e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 outline-none focus:border-[#f58220] dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {!options.some((o) => o.value === scope) && <option value={scope}>{scope === HQ ? "Head Office" : scope === ALL ? "All branches" : "Selected branch"}</option>}
              {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        ) : registration && (
          <span className="font-semibold text-slate-700 dark:text-slate-200">{registration.name} – GSTIN {registration.gstin || "not saved"}</span>
        )}
        {registration && (
          <span role="note" className={registration.statutory ? "text-slate-500" : "font-semibold text-amber-700 dark:text-amber-400"}>
            {registration.statutory ? `GST return figures for this GSTIN only${registration.state ? ` (${registration.state})` : ""}.` : registration.note}
          </span>
        )}
        {kind !== "gst" && scope === ALL && <span className="text-slate-500">Totals of every branch, for management only.</span>}
      </div>
      <div key={scope} className="contents">{children}</div>
    </>
  );
}
