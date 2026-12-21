export type SalesInvoiceCalculationLine = {
  qty: number;
  rate: number;
  discountPct: number;
  taxPct: number;
};

// The server bills a product line at its Set Price channel price and the
// item's GST rate, whatever the form sends, so those fields are read-only on
// product lines; a different price is given through the discount.
export const MASTER_PRICE_HINT = "Price and GST come from Set Price / Item Master. Use Disc % to change the amount.";

export const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function calculateSalesInvoiceLine(line: SalesInvoiceCalculationLine) {
  const gross = line.qty * line.rate;
  const discAmt = round2(gross * line.discountPct / 100);
  const taxable = gross - discAmt;
  const taxAmt = round2(taxable * line.taxPct / 100);
  return { discAmt, taxAmt, amount: round2(taxable + taxAmt) };
}

const GST_SLABS = [0, 0.25, 3, 5, 12, 18, 28, 40];

export type SavedInvoiceLine = {
  quantity?: number | string | null;
  price?: number | string | null;
  discountPct?: number | string | null;
  taxAmount?: number | string | null;
};

/**
 * GST rate a saved invoice line was charged at. A saved line keeps its tax
 * amount but not its rate, and the product's rate today may differ (changed
 * since, or a lot billed at its own rate). The rate is the slab that gives
 * back the saved tax with the server's rounding; `preferred` (the product's
 * current rate) wins when it also fits.
 */
export function savedLineTaxRate(line: SavedInvoiceLine, preferred?: number | string | null): number | null {
  const hint = preferred != null && preferred !== "" && Number.isFinite(Number(preferred)) ? Number(preferred) : null;
  if (line.taxAmount == null || line.taxAmount === "") return hint;
  const tax = Number(line.taxAmount) || 0;
  const gross = (Number(line.quantity) || 0) * (Number(line.price) || 0);
  const taxable = gross - round2(gross * (Number(line.discountPct) || 0) / 100);
  if (!(taxable > 0)) return hint ?? 0;
  const fits = (rate: number) => Math.abs(Math.round(taxable * rate) / 100 - tax) < 0.005;
  const candidates = hint != null ? [hint, ...GST_SLABS] : GST_SLABS;
  return candidates.find(fits) ?? round2(tax / taxable * 100);
}

export function displayPrice(rateWithoutTax: number, taxPct: number, withTax: boolean) {
  return withTax ? round2(rateWithoutTax * (1 + taxPct / 100)) : Number(rateWithoutTax.toFixed(4));
}

export function rateWithoutTax(displayedPrice: number, taxPct: number, withTax: boolean) {
  if (!withTax) return displayedPrice;
  const factor = 1 + taxPct / 100;
  return factor > 0 ? displayedPrice / factor : displayedPrice;
}
