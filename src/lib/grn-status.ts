// GRN review status shown in GRN history, KPI cards, export and details.
// Derived from the stored GRN status plus its inspected quantities:
//   PENDING    draft, waiting for approval (nothing posted)
//   APPROVED   posted, every delivered unit accepted
//   PARTIAL    posted, some units accepted and some rejected
//   REJECTED   every delivered unit rejected (nothing entered stock)
//   CANCELLED  draft cancelled

export type GRNReviewStatus = "PENDING" | "APPROVED" | "PARTIAL" | "REJECTED" | "CANCELLED";

export const GRN_REVIEW_LABEL: Record<GRNReviewStatus, string> = {
  PENDING: "Pending approval",
  APPROVED: "Approved",
  PARTIAL: "Partially approved",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

export const GRN_REVIEW_BADGE: Record<GRNReviewStatus, string> = {
  PENDING: "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400",
  APPROVED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400",
  PARTIAL: "bg-orange-100 text-orange-700 dark:bg-orange-500/10 dark:text-orange-400",
  REJECTED: "bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400",
  CANCELLED: "bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-400",
};

const num = (v: unknown) => Number(v) || 0;
const round = (n: number) => Math.round(n * 1000) / 1000;

export function grnQuantities(grn: { items?: Array<{ receivedQty?: number; acceptedQty?: number; rejectedQty?: number }> }) {
  const items = grn.items || [];
  return {
    received: round(items.reduce((s, i) => s + num(i.receivedQty), 0)),
    accepted: round(items.reduce((s, i) => s + num(i.acceptedQty), 0)),
    rejected: round(items.reduce((s, i) => s + num(i.rejectedQty), 0)),
  };
}

export function grnReviewStatus(grn: { status?: string; items?: any[] }): GRNReviewStatus {
  const status = String(grn.status || "").toUpperCase();
  if (status === "PENDING" || status === "DRAFT") return "PENDING";
  if (status === "CANCELLED") return "CANCELLED";
  if (status === "REJECTED") return "REJECTED";
  const q = grnQuantities(grn);
  if (q.received > 0 && q.accepted <= 0) return "REJECTED";
  return q.rejected > 0 ? "PARTIAL" : "APPROVED";
}

/** Inspection result of one GRN line. */
export function grnLineResult(item: { receivedQty?: number; acceptedQty?: number; rejectedQty?: number }): "APPROVED" | "PARTIAL" | "REJECTED" {
  if (num(item.acceptedQty) <= 0 && num(item.receivedQty) > 0) return "REJECTED";
  return num(item.rejectedQty) > 0 ? "PARTIAL" : "APPROVED";
}

/** Purchase bills raised by GRN approval (one per posted GRN with accepted goods). */
export function grnBills(grns: Array<{ invoices?: any[] }>) {
  const bills = grns.flatMap(g => g.invoices || []);
  const unique = Array.from(new Map(bills.map(b => [b.id, b])).values());
  return {
    count: unique.length,
    amount: Math.round(unique.reduce((s, b) => s + num(b.amount), 0) * 100) / 100,
    unpaid: unique.filter(b => String(b.status || "").toUpperCase() !== "PAID").length,
  };
}

/** Counts per review status for the KPI cards. */
export function grnStatusCounts(grns: Array<{ status?: string; items?: any[] }>): Record<GRNReviewStatus | "ALL", number> {
  const counts: Record<GRNReviewStatus | "ALL", number> = { ALL: grns.length, PENDING: 0, APPROVED: 0, PARTIAL: 0, REJECTED: 0, CANCELLED: 0 };
  for (const g of grns) counts[grnReviewStatus(g)]++;
  return counts;
}
