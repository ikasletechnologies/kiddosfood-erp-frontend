type Drawer = {
  cashTotal: number;
  cashRefundTotal?: number | null;
  openingCash?: number | null;
  countedCash?: number | null;
};

export function drawerTotals(record: Drawer) {
  const { cashTotal, cashRefundTotal, openingCash, countedCash } = record;
  if (cashRefundTotal == null || openingCash == null) return null;
  const expected = Number((openingCash + cashTotal - cashRefundTotal).toFixed(2));
  return { expected, variance: countedCash == null ? null : Number((countedCash - expected).toFixed(2)) };
}
