/** What is still to be paid: the same rule as the invoice list (only PAID/SUCCESS payments that are not cancelled count). */
export function invoiceOutstanding(inv: any): number {
  const total = Number(inv.finalAmount ?? inv.order?.totalAmount ?? 0) || 0;
  const payments: any[] = Array.isArray(inv.payments) ? inv.payments : [];
  const paid = payments
    .filter(p => !p.isCancelled && (p.status === "PAID" || p.status === "SUCCESS"))
    .reduce((sum, p) => sum + (Number(p.paidAmount) || 0), 0);
  return Math.max(0, Math.round((total - paid) * 100) / 100);
}

/**
 * Who the invoice was billed to. `order.franchiseId` is the SELLER (set on every
 * order), so it must never be read as the buyer: without a party type the buyer
 * is a customer.
 */
export function invoicePaymentParty(inv: any): { entityType: string; entityId: string | undefined } {
  const order = inv.order || {};
  const entityType: string = order.partyType || inv.partyType || "CUSTOMER";
  const partyId = order.partyId || inv.partyId;
  return {
    entityType,
    entityId: (entityType === "CUSTOMER" ? order.customerId || inv.customerId || partyId : partyId) || undefined,
  };
}
