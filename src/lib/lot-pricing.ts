// Product selling prices (Production > Set Price) and finished-goods lot
// selection on sales documents / POS. Every finished product SKU has three
// prices — Customer, Dealer, Franchise — and the party on the document picks
// one. Lots carry stock, production cost, expiry and traceability only; a lot
// never changes a line's price. The server is authoritative for every price,
// cost and stock check; these helpers only total and format what it returns
// (money in whole paise, averages for display only).

import { markedPrice, type PartyOption } from "@/lib/party-options";

/** Set Price status of a product: all three prices set, or not yet. */
export const PRODUCT_FULLY_PRICED = "FULLY_PRICED";
export const PRODUCT_PRICING_PENDING = "PRICING_PENDING";

export type PartyType = "CUSTOMER" | "DEALER" | "FRANCHISE";
export const PRICE_TIERS: Array<{ key: "customerPrice" | "dealerPrice" | "franchisePrice"; label: string; party: PartyType }> = [
  { key: "customerPrice", label: "Customer", party: "CUSTOMER" },
  { key: "dealerPrice", label: "Dealer", party: "DEALER" },
  { key: "franchisePrice", label: "Franchise", party: "FRANCHISE" },
];

export type PricingField = "customerPrice" | "dealerPrice" | "franchisePrice" | "upcountryFranchisePrice" | "mrp" | "whiteLabelCost";
export const SKU_PRICE_FIELDS: Array<{ key: PricingField; label: string; selling: boolean }> = [
  ...PRICE_TIERS.map(({ key, label }) => ({ key, label, selling: true })),
  { key: "upcountryFranchisePrice", label: "Upcountry Franchise", selling: true },
  { key: "mrp", label: "MRP (including GST)", selling: false },
  { key: "whiteLabelCost", label: "White Label Cost", selling: false },
];

export function mrpWarning(customerPriceExclTax: number | null | undefined, mrp: number | null | undefined, taxPercent: number): string | null {
  if (!(Number(customerPriceExclTax) > 0) || !(Number(mrp) > 0)) return null;
  return Math.round(Number(customerPriceExclTax) * (1 + taxPercent / 100) * 100) > Math.round(Number(mrp) * 100)
    ? "Warning: Customer price including GST exceeds MRP."
    : null;
}

/** Only explicit SKU channel prices count as configured; lot status and cost do not. */
export function productPricingStatus(prices: { customerPrice?: number | null; dealerPrice?: number | null; franchisePrice?: number | null }) {
  return PRICE_TIERS.every(({ key }) => Number.isFinite(Number(prices[key])) && Number(prices[key]) > 0)
    ? PRODUCT_FULLY_PRICED : PRODUCT_PRICING_PENDING;
}

/**
 * The selling price for a party type: that tier's own price when set (> 0);
 * otherwise the master base price, matching the server's resolver; otherwise
 * null — never ₹0.
 */
export function partyPrice(p: { customerPrice?: number | null; dealerPrice?: number | null; franchisePrice?: number | null; basePrice?: number | null; price?: number | null } | null | undefined, party: PartyOption): number | null {
  if (!p) return null;
  const marked = markedPrice(p, party);
  if (marked !== null) return marked || null;
  const tier = party === "DEALER" ? p.dealerPrice : party === "FRANCHISE" ? p.franchisePrice : p.customerPrice;
  const pos = (v: unknown) => (Number(v) > 0 ? Number(v) : null);
  return pos(tier) ?? pos(p.basePrice) ?? pos(p.price);
}

/** A lot as returned by /api/sales/lot-options and /api/sales/set-price/lots. */
export interface SaleLot {
  id: string;
  lotNumber: string;
  batchNumber: string;
  productId: string | null;
  productName: string;
  sku: string;
  unit: string;
  packSize: string | null;
  productionBatchCode: string | null;
  productionDate: string | null;
  packagingDate: string | null;
  expiryDate: string | null;
  warehouse: { id: string; name: string } | null;
  location: string;
  producedQty: number;
  currentQty: number;
  reservedQty: number;
  availableQty: number;
  taxPercent: number;
  /** Present only for roles allowed to see cost. */
  unitCost?: number | null;
  stockValue?: number | null;
  sellable?: boolean;
  selectable?: boolean;
  stockStatus?: string;
  category?: string | null;
  productionBatchId?: string | null;
}

const rupee = (n: number) => `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * The price a product search should show: the party's price, or "Awaiting
 * Price" when none is set yet. Never shows ₹0 as a price.
 */
export function catalogPrice(price: number | null | undefined): {
  price: number | null; label: string; source: "MASTER" | "NONE";
} {
  const p = Number(price) || 0;
  if (p > 0) return { price: p, label: rupee(p), source: "MASTER" };
  return { price: null, label: "Awaiting Price", source: "NONE" };
}

/** One lot's share of a sales line, as chosen in the lot selector. */
export interface LotAllocation {
  lotId: string;
  lotNumber: string;
  batchNumber: string;
  quantity: number;
  /** The line's selling price per unit excluding GST (the party's price — the same for every lot). */
  price: number;
  unitCost: number | null;
  taxPercent: number;
}

const paise = (rupees: number) => Math.round((Number(rupees) || 0) * 100);
const rupees = (p: number) => p / 100;

export const formatINR = (n: number | null | undefined) =>
  n == null ? "—" : `₹${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtAbs = (n: number) => `₹${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export interface AllocationSummary {
  totalQuantity: number;
  /** Σ quantity × price — exact, never rebuilt from an average. */
  totalValue: number;
  weightedAvgPrice: number | null;
  totalCost: number | null;
  weightedAvgCost: number | null;
  profit: number | null;
  marginPct: number | null;
  costUnavailableLots: number;
}

/** Totals of a lot split: Σ quantity × price, and cost/profit from each lot's own production cost. */
export function summarizeAllocations(allocations: Array<Pick<LotAllocation, "quantity" | "price" | "unitCost">>): AllocationSummary {
  const lines = allocations.filter((a) => Number(a.quantity) > 0);
  const qty = lines.reduce((s, a) => s + Number(a.quantity), 0);
  const valueP = lines.reduce((s, a) => s + Math.round(paise(a.price) * Number(a.quantity)), 0);
  const costed = lines.filter((a) => a.unitCost != null && Number.isFinite(Number(a.unitCost)));
  const costedQty = costed.reduce((s, a) => s + Number(a.quantity), 0);
  const costedValueP = costed.reduce((s, a) => s + Math.round(paise(a.price) * Number(a.quantity)), 0);
  const costP = costed.reduce((s, a) => s + Math.round(paise(a.unitCost as number) * Number(a.quantity)), 0);
  const profitP = costedValueP - costP;
  return {
    totalQuantity: qty,
    totalValue: rupees(valueP),
    weightedAvgPrice: qty > 0 ? rupees(Math.round(valueP / qty)) : null,
    totalCost: costed.length ? rupees(costP) : null,
    weightedAvgCost: costedQty > 0 ? rupees(Math.round(costP / costedQty)) : null,
    profit: costed.length ? rupees(profitP) : null,
    marginPct: costed.length && costedValueP > 0 ? Math.round((profitP / costedValueP) * 10000) / 100 : null,
    costUnavailableLots: lines.length - costed.length,
  };
}

/** Per-lot result for the selector: unit and line profit, and a warning when below cost. */
export function allocationProfit(a: Pick<LotAllocation, "lotNumber" | "quantity" | "price" | "unitCost">) {
  if (a.unitCost == null) return { unitProfit: null, lineProfit: null, warning: null as string | null };
  const unitP = paise(a.price) - paise(a.unitCost);
  const lineP = Math.round(unitP * Number(a.quantity || 0));
  return { unitProfit: rupees(unitP), lineProfit: rupees(lineP), warning: lotLossWarning(a.lotNumber, rupees(unitP), a.quantity, rupees(lineP)) };
}

/** "Lot A is being sold ₹17 below production cost per packet. Estimated loss for 5 packets: ₹85." */
export function lotLossWarning(label: string, unitProfit: number | null, quantity: number, lineProfit: number | null): string | null {
  if (unitProfit == null || lineProfit == null || !(lineProfit < 0)) return null;
  const qty = Number(quantity) || 0;
  const units = `${qty.toLocaleString("en-IN", { maximumFractionDigits: 3 })} packet${qty === 1 ? "" : "s"}`;
  return `Lot ${label} is being sold ${fmtAbs(unitProfit)} below production cost per packet. Estimated loss for ${units}: ${fmtAbs(lineProfit)}.`;
}

/** Price check against a production cost: "Warning: Selling price is ₹17 below production cost per packet. Estimated loss: ₹17 per packet." */
export function priceCheck(price: number, taxInclusive: boolean, taxPercent: number, unitCost: number | null | undefined) {
  const t = Math.max(0, Number(taxPercent) || 0);
  const exclP = taxInclusive ? Math.round(paise(price) / (1 + t / 100)) : paise(price);
  const inclP = taxInclusive ? paise(price) : Math.round(paise(price) * (1 + t / 100));
  if (unitCost == null || !(Number(unitCost) > 0)) {
    return { priceExclTax: rupees(exclP), priceInclTax: rupees(inclP), unitProfit: null, marginPct: null, belowCost: false, warning: null as string | null };
  }
  const profitP = exclP - paise(unitCost);
  return {
    priceExclTax: rupees(exclP),
    priceInclTax: rupees(inclP),
    unitProfit: rupees(profitP),
    marginPct: exclP > 0 ? Math.round((profitP / exclP) * 10000) / 100 : null,
    belowCost: profitP < 0,
    warning: profitP < 0
      ? `Warning: Selling price is ${fmtAbs(rupees(profitP))} below production cost per packet. Estimated loss: ${fmtAbs(rupees(profitP))} per packet.`
      : null,
  };
}

/** Suggested split of `quantity` over selectable lots, oldest first (what FIFO would issue). */
export function fifoSuggestion(lots: SaleLot[], quantity: number): Record<string, number> {
  let remaining = Math.max(0, Number(quantity) || 0);
  const out: Record<string, number> = {};
  for (const lot of lots) {
    if (!lot.selectable || remaining <= 0) continue;
    const take = Math.min(Math.floor(lot.availableQty), remaining);
    if (take > 0) { out[lot.id] = take; remaining -= take; }
  }
  return out;
}

/** Non-binding FEFO suggestion; receipt/packaging date is the FIFO tie-breaker. */
export function fefoSuggestion(lots: SaleLot[], quantity: number): Record<string, number> {
  const expiry = (lot: SaleLot) => lot.expiryDate ? new Date(lot.expiryDate).getTime() : Infinity;
  const receipt = (lot: SaleLot) => new Date(lot.packagingDate || lot.productionDate || 0).getTime();
  const ordered = [...lots].sort((a, b) => (expiry(a) === expiry(b) ? 0 : expiry(a) < expiry(b) ? -1 : 1) || receipt(a) - receipt(b) || a.id.localeCompare(b.id));
  let remaining = Math.max(0, quantity);
  const result: Record<string, number> = {};
  for (const lot of ordered) {
    if (!lot.selectable || remaining <= 0) continue;
    const take = Math.min(remaining, lot.availableQty);
    if (take > 0) { result[lot.id] = take; remaining = Math.max(0, Math.round((remaining - take) * 10000) / 10000); }
  }
  return result;
}

/** Share a non-binding lot pool across repeated SKU rows without suggesting the same units twice. */
export function invoiceLotPool(lots: SaleLot[], manualClaims: Record<string, number> = {}, priorQuantity = 0): SaleLot[] {
  const available = lots.map(lot => ({ ...lot, availableQty: Math.max(0, lot.availableQty - (manualClaims[lot.id] || 0)) }));
  const preceding = fefoSuggestion(available, priorQuantity);
  return available.map(lot => ({ ...lot, availableQty: Math.max(0, lot.availableQty - (preceding[lot.id] || 0)) }));
}

export function toAllocation(lot: SaleLot, quantity: number, price: number): LotAllocation {
  return {
    lotId: lot.id,
    lotNumber: lot.lotNumber,
    batchNumber: lot.batchNumber,
    quantity,
    price: Number(price) || 0,
    unitCost: lot.unitCost ?? null,
    taxPercent: lot.taxPercent,
  };
}

/**
 * Lot selection on a document's lines. The clicked row and every other lot
 * row of the same product are replaced by one row per allocation, placed
 * where the first of them was — so re-opening the selector edits the whole
 * allocation instead of adding to it. `key` reads a row's product and lot.
 */
export function applyLotSelection<T>(
  rows: T[], idx: number, allocations: LotAllocation[],
  key: (r: T) => { productId?: string | null; lotId?: string | null },
  build: (base: T, a: LotAllocation, i: number) => T,
): T[] {
  const clicked = rows[idx];
  if (!clicked || !allocations.length) return rows;
  const productId = key(clicked).productId;
  const replaced = (r: T, i: number) => i === idx || (!!productId && key(r).productId === productId && !!key(r).lotId);
  const first = rows.findIndex(replaced);
  const kept = rows.filter((r, i) => !replaced(r, i));
  const insertAt = rows.slice(0, first).filter((r, i) => !replaced(r, i)).length;
  return [...kept.slice(0, insertAt), ...allocations.map((a, i) => build(clicked, a, i)), ...kept.slice(insertAt)];
}

/** Current quantities per lot for a product's lot rows (to re-open the selector with). */
export function currentLotQuantities<T>(rows: T[], productId: string, key: (r: T) => { productId?: string | null; lotId?: string | null; qty: number }): Record<string, number> {
  const out: Record<string, number> = {};
  rows.forEach((r) => { const k = key(r); if (k.productId === productId && k.lotId) out[k.lotId] = (out[k.lotId] || 0) + (Number(k.qty) || 0); });
  return out;
}

/**
 * Replaces row `idx` with one row per allocation (same product, the lot's
 * quantity and price), keeping every other row as is. `build` copies the
 * product fields from the original row onto each lot row.
 */
export function splitRowIntoLots<T>(rows: T[], idx: number, allocations: LotAllocation[], build: (base: T, a: LotAllocation, i: number) => T): T[] {
  const base = rows[idx];
  if (!base || !allocations.length) return rows;
  return [...rows.slice(0, idx), ...allocations.map((a, i) => build(base, a, i)), ...rows.slice(idx + 1)];
}
