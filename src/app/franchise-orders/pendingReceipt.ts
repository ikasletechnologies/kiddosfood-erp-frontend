type Payment = { paidAmount: number | string; approvedBy?: string | null };

export function pendingReceipt(order: { payments?: Payment[] }) {
  const pending = (order.payments ?? []).filter(p => !p.approvedBy);
  return Number(pending.reduce((sum, p) => sum + Number(p.paidAmount), 0).toFixed(2));
}
