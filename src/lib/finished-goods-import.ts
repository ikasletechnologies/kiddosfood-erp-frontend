// Reads a Finished Goods price list (Excel/CSV rows) into import rows. The
// backend (ProductService.bulkCreateFinishedGoods) decides what is created or
// updated and generates the real SKU; previewSkus only mirrors it on screen.
import { generateSKU } from "@/lib/utils/erp";

export type ImportPriceKey = "sellingPrice" | "dealerPrice" | "franchisePrice" | "upcountryFranchisePrice" | "mrp";
export type FinishedGoodImportRow = {
  category: string;
  name: string;
  size: string;
  unit: string;
  gstPercent: string;
  error?: string;
} & Record<ImportPriceKey, string>;

export const IMPORT_PRICE_COLUMNS: Array<{ key: ImportPriceKey; label: string; headers: string[] }> = [
  { key: "franchisePrice", label: "Local Franchise", headers: ["local franchise", "local franchisee", "franchise", "franchisee"] },
  { key: "upcountryFranchisePrice", label: "Upcountry Franchise", headers: ["upcountry franchise", "upcountry franchisee", "upcountry"] },
  { key: "dealerPrice", label: "Dealer Price", headers: ["dealer"] },
  { key: "sellingPrice", label: "Selling Price", headers: ["selling", "customer", "price", "rate"] },
  { key: "mrp", label: "MRP", headers: ["mrp"] },
];

export const IMPORT_TEMPLATE_HEADERS = ["Category", "Name", "Size", "Unit", "GST %", ...IMPORT_PRICE_COLUMNS.map((c) => c.label)];

// "Local Franchisee Price", "local_franchisee" and "LOCAL FRANCHISEE" are one header.
const headerKey = (h: string) => {
  const key = h.toLowerCase().replace(/[^a-z0-9%]/g, "");
  return key === "price" ? key : key.replace(/price$/, "");
};

function pick(row: Record<string, unknown>, headers: string[]): string {
  const wanted = headers.map(headerKey);
  const column = Object.keys(row).find((k) => wanted.includes(headerKey(k)));
  const value = column === undefined ? "" : row[column];
  return value === undefined || value === null ? "" : String(value).trim();
}

const money = (raw: string) => raw.replace(/₹|rs\.?|,|\s/gi, "");

export function parseFinishedGoodsRow(row: Record<string, unknown>): FinishedGoodImportRow {
  const rawSize = pick(row, ["size", "weight", "quantity"]);
  // "500 ML" holds its own unit; a plain "100" is grams unless a Unit column says otherwise.
  const split = rawSize.match(/^(\d+(?:\.\d+)?)\s*([a-z]+)\.?$/i);
  const size = split ? split[1] : rawSize;
  const unit = (pick(row, ["unit"]) || split?.[2] || (/^\d/.test(size) ? "G" : "")).toUpperCase();

  const prices = Object.fromEntries(IMPORT_PRICE_COLUMNS.map((c) => [c.key, money(pick(row, c.headers))])) as Record<ImportPriceKey, string>;
  const name = pick(row, ["name", "item name", "product name"]);
  const badPrice = IMPORT_PRICE_COLUMNS.find((c) => prices[c.key] !== "" && !(Number(prices[c.key]) >= 0));

  return {
    category: pick(row, ["category"]),
    name,
    size,
    unit,
    gstPercent: pick(row, ["gst %", "gst", "gst percent", "tax"]).replace(/%$/, "").trim(),
    ...prices,
    error: !name ? "Missing name" : badPrice ? `${badPrice.label} is not a valid amount` : undefined,
  };
}

/** The row as the bulk-import API expects it: blank cells are left out, so they never clear a saved price. */
export function toImportPayload(row: FinishedGoodImportRow) {
  const num = (v: string) => (v ? Number(v) : undefined);
  return {
    category: row.category || undefined,
    name: row.name,
    size: row.size || undefined,
    unit: row.unit || undefined,
    gstPercent: num(row.gstPercent),
    sellingPrice: num(row.sellingPrice),
    dealerPrice: num(row.dealerPrice),
    franchisePrice: num(row.franchisePrice),
    upcountryFranchisePrice: num(row.upcountryFranchisePrice),
    mrp: num(row.mrp),
  };
}

/** SKU per row, numbered when different products in the file share one (FG-KARU-500G, FG-KARU2-500G). */
export function previewSkus(rows: FinishedGoodImportRow[]): string[] {
  const owner = new Map<string, string>();
  const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return rows.map((row) => {
    if (!row.name) return "";
    const base = generateSKU("FINISHED_GOOD", row.name, row.size ? `${row.size}${row.unit}` : undefined);
    const identity = `${row.name.trim().replace(/\s+/g, " ").toUpperCase()}|${clean(row.category).replace(/S$/, "")}`;
    const cut = row.size ? base.lastIndexOf("-") : -1;
    for (let n = 1; ; n++) {
      const sku = n === 1 ? base : cut > 0 ? `${base.slice(0, cut)}${n}${base.slice(cut)}` : `${base}-${n}`;
      if (!owner.has(sku)) owner.set(sku, identity);
      if (owner.get(sku) === identity) return sku;
    }
  });
}
