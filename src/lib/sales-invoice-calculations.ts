export type SalesInvoiceCalculationLine = {
  qty: number;
  rate: number;
  discountPct: number;
  taxPct: number;
};

export const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function calculateSalesInvoiceLine(line: SalesInvoiceCalculationLine) {
  const gross = line.qty * line.rate;
  const discAmt = round2(gross * line.discountPct / 100);
  const taxable = gross - discAmt;
  const taxAmt = round2(taxable * line.taxPct / 100);
  return { discAmt, taxAmt, amount: round2(taxable + taxAmt) };
}

export function displayPrice(rateWithoutTax: number, taxPct: number, withTax: boolean) {
  return withTax ? round2(rateWithoutTax * (1 + taxPct / 100)) : Number(rateWithoutTax.toFixed(4));
}

export function rateWithoutTax(displayedPrice: number, taxPct: number, withTax: boolean) {
  if (!withTax) return displayedPrice;
  const factor = 1 + taxPct / 100;
  return factor > 0 ? displayedPrice / factor : displayedPrice;
}
