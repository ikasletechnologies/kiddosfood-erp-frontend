// One product name covers several packs (POONGAR 100 G and 500 G) and sometimes
// several categories (FOXTAIL MILLET noodles and pasta). Lists show this label
// beside the name so those rows do not look like duplicates.
const GENERIC_CATEGORIES = new Set(["FINISHED_GOOD", "FINISHED_PRODUCT", "FINISHED", "AUTOMATED SYNC"]);

/** "500 G" from FG-POON-500G; "" when the SKU carries no pack size. */
export function packSizeLabel(sku?: string | null): string {
  const m = (sku || "").match(/-(\d+(?:\.\d+)?)(KG|G|ML|L|PCS|PC)$/i);
  return m ? `${m[1]} ${m[2].toUpperCase()}` : "";
}

/** "500 G · TRADITIONAL RICES", leaving out whatever is unknown. */
export function variantLabel(p: { sku?: string | null; category?: string | null }): string {
  const category = (p.category || "").trim();
  return [packSizeLabel(p.sku), GENERIC_CATEGORIES.has(category.toUpperCase()) ? "" : category].filter(Boolean).join(" · ");
}
