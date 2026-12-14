// Purchase Return statuses. GRN-rejection returns (rejected at goods
// inspection) follow a logistics lifecycle; manual returns keep
// PENDING -> COMPLETED / CANCELLED. Mirrors backend GRN_RETURN_FLOW.

export const RETURN_STATUS_LABEL: Record<string, string> = {
  PENDING: "Return pending",
  APPROVED: "Approved / ready to dispatch",
  RETURNED_TO_VENDOR: "Returned to vendor",
  VENDOR_ACKNOWLEDGED: "Vendor acknowledged",
  CREDIT_PENDING: "Credit pending",
  REPLACEMENT_PENDING: "Replacement pending",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const RETURN_STATUS_STYLE: Record<string, { color: string; bg: string; border: string }> = {
  PENDING: { color: "text-amber-600 dark:text-amber-400", bg: "bg-amber-50 dark:bg-amber-950/30", border: "border-amber-200 dark:border-amber-900/40" },
  APPROVED: { color: "text-blue-600 dark:text-blue-400", bg: "bg-blue-50 dark:bg-blue-950/30", border: "border-blue-200 dark:border-blue-900/40" },
  RETURNED_TO_VENDOR: { color: "text-indigo-600 dark:text-indigo-400", bg: "bg-indigo-50 dark:bg-indigo-950/30", border: "border-indigo-200 dark:border-indigo-900/40" },
  VENDOR_ACKNOWLEDGED: { color: "text-violet-600 dark:text-violet-400", bg: "bg-violet-50 dark:bg-violet-950/30", border: "border-violet-200 dark:border-violet-900/40" },
  CREDIT_PENDING: { color: "text-orange-600 dark:text-orange-400", bg: "bg-orange-50 dark:bg-orange-950/30", border: "border-orange-200 dark:border-orange-900/40" },
  REPLACEMENT_PENDING: { color: "text-fuchsia-600 dark:text-fuchsia-400", bg: "bg-fuchsia-50 dark:bg-fuchsia-950/30", border: "border-fuchsia-200 dark:border-fuchsia-900/40" },
  COMPLETED: { color: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-950/30", border: "border-emerald-200 dark:border-emerald-900/40" },
  CANCELLED: { color: "text-gray-600 dark:text-slate-400", bg: "bg-gray-50 dark:bg-white/5", border: "border-gray-200 dark:border-white/10" },
};

/** Ordered steps shown as a progress tracker for GRN-rejection returns. */
export const GRN_RETURN_STEPS = [
  { key: "PENDING", label: "Return pending" },
  { key: "APPROVED", label: "Approved" },
  { key: "RETURNED_TO_VENDOR", label: "Dispatched" },
  { key: "VENDOR_ACKNOWLEDGED", label: "Acknowledged" },
  { key: "RESOLUTION", label: "Credit / replacement" },
  { key: "COMPLETED", label: "Resolved" },
] as const;

/** Index of the current step for a GRN-rejection return. */
export function grnReturnStepIndex(status: string): number {
  switch (status) {
    case "PENDING": return 0;
    case "APPROVED": return 1;
    case "RETURNED_TO_VENDOR": return 2;
    case "VENDOR_ACKNOWLEDGED": return 3;
    case "CREDIT_PENDING": case "REPLACEMENT_PENDING": return 4;
    case "COMPLETED": return 5;
    default: return 0;
  }
}

/** Open (unresolved) statuses: shown on the "Product Returns" tab. */
export const isOpenReturnStatus = (status: string) => status !== "COMPLETED" && status !== "CANCELLED";

export const returnStatusLabel = (status: string) => RETURN_STATUS_LABEL[status] || status;
