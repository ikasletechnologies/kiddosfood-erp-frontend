// Reading an HSN & GST sheet (Excel/CSV) into edits of the item list. The
// backend (GstDetailsService) checks the same rules again before saving.

export const ITEM_GST_RATES = [0, 5, 12, 18, 28, 40];

export type GstItem = { sku: string; name: string; category: string; hsnCode: string; gstRate: number };
/** What the user typed for one item; a missing field is unchanged. */
export type GstEdit = { hsnCode?: string; gstRate?: number };
export type GstEdits = Record<string, GstEdit>;

export const SHEET_HEADERS = ["SKU", "Item", "Category", "HSN Code", "GST %"];

export const hsnError = (hsn: string) => (/^(\d{4}|\d{6}|\d{8})$/.test(hsn) ? "" : "HSN must be 4, 6 or 8 digits");

/** Excel turns 0901 into the number 901: an odd length means the first zero was lost. */
export function readHsn(raw: unknown): string {
  const text = String(raw ?? "").replace(/[\s.]/g, "");
  return /^(\d{3}|\d{5}|\d{7})$/.test(text) ? `0${text}` : text;
}

const cell = (row: Record<string, unknown>, names: string[]) => {
  const key = Object.keys(row).find(k => names.includes(k.toLowerCase().replace(/[^a-z]/g, "")));
  return key === undefined ? "" : String(row[key] ?? "").trim();
};

/** The edit with values equal to the saved ones dropped; null when nothing is left to save. */
export function realEdit(item: GstItem, edit: GstEdit): GstEdit | null {
  const next: GstEdit = {};
  if (edit.hsnCode !== undefined && edit.hsnCode !== item.hsnCode) next.hsnCode = edit.hsnCode;
  if (edit.gstRate !== undefined && edit.gstRate !== item.gstRate) next.gstRate = edit.gstRate;
  return Object.keys(next).length ? next : null;
}

/** Rows are matched by SKU. A blank cell keeps the saved value; a row with a problem is not used at all. */
export function readSheet(rows: Record<string, unknown>[], items: GstItem[]): { edits: GstEdits; problems: string[] } {
  const bySku = new Map(items.map(i => [i.sku.toUpperCase(), i]));
  const edits: GstEdits = {};
  const problems: string[] = [];
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const line = `Row ${index + 2}`;
    const sku = cell(row, ["sku", "itemcode", "skucode"]).toUpperCase();
    const hsn = readHsn(cell(row, ["hsncode", "hsn", "hsnsac"]));
    const rate = cell(row, ["gst", "gstrate", "gstpercent", "tax"]).replace(/%$/, "").trim();
    if (!sku && !hsn && !rate) return;
    const item = bySku.get(sku);
    if (!item) { problems.push(`${line}: ${sku ? `SKU ${sku} is not in the item list` : "SKU is missing"}`); return; }
    if (seen.has(sku)) { problems.push(`${line}: SKU ${sku} is listed twice; the first row is used`); return; }
    seen.add(sku);
    if (hsn && hsnError(hsn)) { problems.push(`${line} (${item.name}): ${hsnError(hsn)}, found "${hsn}"`); return; }
    if (rate && !ITEM_GST_RATES.includes(Number(rate))) { problems.push(`${line} (${item.name}): GST % must be ${ITEM_GST_RATES.join(", ")}, found "${rate}"`); return; }
    const edit = realEdit(item, { ...(hsn ? { hsnCode: hsn } : {}), ...(rate ? { gstRate: Number(rate) } : {}) });
    if (edit) edits[item.sku] = edit;
  });
  return { edits, problems };
}
