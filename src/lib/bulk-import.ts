// Excel/CSV import of sale invoices and recipes: the file format shown to the
// user, the sample file, and reading a file into rows. The backend
// (BulkImportService) checks every row and decides what is saved.
import * as XLSX from "xlsx";
import api from "@/lib/api/base";

export interface ImportColumn {
  key: string;
  label: string;
  required?: boolean;
  type?: "text" | "number" | "date";
  help: string;
  /** Other accepted headings. */
  aliases?: string[];
}
export type ImportRow = { row: number } & Record<string, string | number>;
export interface ImportResult { ref: string; rows: number[]; status: "ready" | "created" | "duplicate" | "invalid"; summary?: string; total?: number; message?: string }

export interface ImportSpec {
  title: string;
  noun: string;
  url: string;
  templateFile: string;
  /** Rows with the same value here are one invoice / one recipe. */
  groupBy: string;
  columns: ImportColumn[];
  notes: string[];
  link?: { text: string; href: string };
  samples: Array<Record<string, string | number>>;
}

export const MAX_IMPORT_ROWS = 1000;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const DOCUMENTS_PER_REQUEST = 20;

export const SALES_INVOICE_IMPORT: ImportSpec = {
  title: "Import Sale Invoices",
  noun: "invoice",
  url: "/api/bulk-import/sales-invoices",
  templateFile: "sale_invoice_import_template.xlsx",
  groupBy: "invoiceNo",
  columns: [
    { key: "invoiceNo", label: "Invoice No", required: true, help: "Your own number, e.g. OLD-101. Repeat it on every item row of the same invoice.", aliases: ["Invoice Number", "Bill No"] },
    { key: "invoiceDate", label: "Invoice Date", type: "date", help: "DD/MM/YYYY, up to 31 days back. Empty = today.", aliases: ["Date"] },
    { key: "partyType", label: "Party Type", help: "Customer, Dealer or Franchise. Empty = Customer." },
    { key: "partyName", label: "Party Name", help: "As saved in the ERP. Party Name or Phone is needed.", aliases: ["Customer Name", "Customer"] },
    { key: "phone", label: "Phone", help: "10 digits. Finds the party even when two have the same name.", aliases: ["Mobile", "Phone Number"] },
    { key: "placeOfSupply", label: "Place of Supply", help: "State name. Empty = the party's saved state.", aliases: ["State", "State of Supply"] },
    { key: "sku", label: "SKU", required: true, help: "Finished good code, e.g. FG-ALLI-500G.", aliases: ["Item Code", "Product SKU"] },
    { key: "quantity", label: "Quantity", required: true, type: "number", help: "Number of packs.", aliases: ["Qty"] },
    { key: "price", label: "Price", type: "number", help: "Price without GST, only to cross-check. The bill uses the Set Price amount; a different price is refused.", aliases: ["Rate", "Price/Unit"] },
    { key: "discountPct", label: "Discount %", type: "number", help: "0 to 100. Empty = the product's own discount.", aliases: ["Discount"] },
    { key: "deliveryCharge", label: "Delivery Charge", type: "number", help: "For the whole invoice; first row is enough." },
    { key: "paymentType", label: "Payment Type", help: "Cash or Credit. Empty = Cash." },
    { key: "receivedAmount", label: "Received Amount", type: "number", help: "Cash already received. Empty = 0, so the invoice is Unpaid.", aliases: ["Received", "Paid Amount"] },
    { key: "notes", label: "Notes", help: "Optional." },
  ],
  notes: [
    "One row = one item. An invoice with 3 items has 3 rows with the same Invoice No.",
    "Customers, dealers, franchises and products must already be in the ERP.",
    "GST, round off and totals are worked out by the ERP.",
    "Stock is not reduced by the import. It leaves when the goods are dispatched, as with a normal invoice.",
  ],
  samples: [
    { invoiceNo: "SAMPLE-1", invoiceDate: "20/12/2026", partyType: "Customer", partyName: "Ravi Stores", phone: "9000000001", placeOfSupply: "Tamil Nadu", sku: "FG-ALLI-500G", quantity: 10, discountPct: 0, paymentType: "Cash", receivedAmount: 2000 },
    { invoiceNo: "SAMPLE-1", sku: "FG-ALLI-250G", quantity: 5 },
    { invoiceNo: "SAMPLE-2", invoiceDate: "21/12/2026", partyType: "Dealer", partyName: "Sri Traders", phone: "9000000002", placeOfSupply: "Kerala", sku: "FG-ALLI-500G", quantity: 25, paymentType: "Credit" },
  ],
};

export const RECIPE_IMPORT: ImportSpec = {
  title: "Import Recipes",
  noun: "recipe",
  url: "/api/bulk-import/recipes",
  templateFile: "recipe_import_template.xlsx",
  groupBy: "recipeName",
  columns: [
    { key: "recipeName", label: "Recipe Name", required: true, help: "Repeat it on every ingredient row of the same recipe.", aliases: ["Recipe"] },
    { key: "category", label: "Category", required: true, help: "e.g. Spice Blends. First row is enough. A new category is created." },
    { key: "yieldQty", label: "Yield Qty", required: true, type: "number", help: "How much these ingredients make. First row is enough.", aliases: ["Yield", "Output Qty"] },
    { key: "yieldUnit", label: "Yield Unit", required: true, help: "KG, G, L, ML, PCS or BOX.", aliases: ["Output Unit"] },
    { key: "ingredient", label: "Ingredient", required: true, help: "Raw material name or SKU, as saved in the ERP.", aliases: ["Raw Material", "Ingredient Name"] },
    { key: "quantity", label: "Quantity", required: true, type: "number", help: "More than 0.", aliases: ["Qty"] },
    { key: "unit", label: "Unit", required: true, help: "KG, G, L, ML or PCS. Must suit how the material is stocked (weight, volume or count)." },
    { key: "durationMinutes", label: "Duration (Minutes)", type: "number", help: "Optional.", aliases: ["Duration"] },
    { key: "instructions", label: "Instructions", help: "Optional. First row is enough.", aliases: ["Method"] },
  ],
  notes: [
    "One row = one ingredient. A recipe with 5 ingredients has 5 rows with the same Recipe Name.",
    "Raw materials must already be in the ERP.",
    "A recipe that already exists is skipped and never changed.",
  ],
  link: { text: "Recipes in a Word file (.docx)? Upload them here", href: "/production/recipes/import" },
  samples: [
    { recipeName: "SAMPLE Idli Podi", category: "Spice Blends", yieldQty: 1, yieldUnit: "KG", ingredient: "Urad Dal", quantity: 600, unit: "G", durationMinutes: 45, instructions: "Roast, cool and grind." },
    { recipeName: "SAMPLE Idli Podi", ingredient: "Red Chilli", quantity: 250, unit: "G" },
    { recipeName: "SAMPLE Idli Podi", ingredient: "Salt", quantity: 0.15, unit: "KG" },
  ],
};

const headerKey = (h: unknown) => String(h ?? "").toLowerCase().replace(/[^a-z0-9%]/g, "");

export function downloadTemplate(spec: ImportSpec) {
  const data = XLSX.utils.aoa_to_sheet([
    spec.columns.map((c) => c.label),
    ...spec.samples.map((s) => spec.columns.map((c) => s[c.key] ?? "")),
  ]);
  data["!cols"] = spec.columns.map((c) => ({ wch: Math.max(14, c.label.length + 3) }));
  const guide = XLSX.utils.aoa_to_sheet([
    ["Column", "Needed?", "What to enter"],
    ...spec.columns.map((c) => [c.label, c.required ? "Required" : "Optional", c.help]),
    [],
    ["Rules"],
    ...spec.notes.map((n) => [n]),
    ["Rows starting with SAMPLE are examples and are ignored."],
  ]);
  guide["!cols"] = [{ wch: 22 }, { wch: 12 }, { wch: 95 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, data, "Data");
  XLSX.utils.book_append_sheet(wb, guide, "Instructions");
  XLSX.writeFile(wb, spec.templateFile);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** An Excel date, DD/MM/YYYY or YYYY-MM-DD as yyyy-mm-dd; anything else unchanged, for the server to refuse. */
export function importDate(value: unknown): string {
  if (typeof value === "number") {
    const d = XLSX.SSF.parse_date_code(value);
    return d ? `${d.y}-${pad(d.m)}-${pad(d.d)}` : String(value);
  }
  const raw = String(value ?? "").trim();
  const dmy = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  return dmy ? `${dmy[3]}-${pad(Number(dmy[2]))}-${pad(Number(dmy[1]))}` : raw;
}

/** Reads the first sheet. Throws a message for the user when the file cannot be used. */
export function readImportFile(data: ArrayBuffer, fileName: string, spec: ImportSpec): ImportRow[] {
  if (!/\.(xlsx|xls|csv)$/i.test(fileName)) throw new Error("Choose an Excel (.xlsx, .xls) or CSV (.csv) file.");
  if (data.byteLength > MAX_IMPORT_BYTES) throw new Error("The file is larger than 5 MB.");
  let sheet: XLSX.WorkSheet;
  try {
    // raw: keeps CSV text as typed, so 05/12/2026 is not read as 12 May.
    const wb = XLSX.read(data, { type: "array", raw: true });
    sheet = wb.Sheets[wb.SheetNames[0]];
  } catch {
    throw new Error("Could not read that file. Save it as .xlsx or .csv and try again.");
  }
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true, blankrows: true });
  const headings = (grid[0] || []).map(headerKey);
  const position = new Map(spec.columns.map((c) => [c.key, headings.findIndex((h) => h !== "" && [c.label, ...(c.aliases || [])].map(headerKey).includes(h))]));
  const missing = spec.columns.filter((c) => c.required && position.get(c.key) === -1);
  if (missing.length) throw new Error(`Column missing: ${missing.map((c) => c.label).join(", ")}. The first row must hold the headings from the template.`);

  const rows: ImportRow[] = [];
  grid.slice(1).forEach((cells, i) => {
    const row: ImportRow = { row: i + 2 };
    for (const c of spec.columns) {
      const value = position.get(c.key) === -1 ? "" : cells[position.get(c.key)!];
      const read = c.type === "date" ? importDate(value) : String(value ?? "").trim();
      if (read !== "") row[c.key] = read;
    }
    if (Object.keys(row).length === 1 || /^sample\b/i.test(String(row[spec.groupBy] ?? ""))) return;
    rows.push(row);
  });
  if (!rows.length) throw new Error("No rows to import. Rows starting with SAMPLE are ignored; enter your own data.");
  if (rows.length > MAX_IMPORT_ROWS) throw new Error(`The file has ${rows.length} rows. Import at most ${MAX_IMPORT_ROWS} at a time.`);
  return rows;
}

/** Sends whole documents in small requests, so a large file cannot time out. */
export async function sendImport(spec: ImportSpec, rows: ImportRow[], dryRun: boolean, onProgress: (done: number, total: number) => void): Promise<ImportResult[]> {
  const groups = new Map<string, ImportRow[]>();
  for (const r of rows) {
    const id = String(r[spec.groupBy] ?? "").toLowerCase().replace(/\s+/g, " ");
    groups.set(id, [...(groups.get(id) || []), r]);
  }
  const documents = Array.from(groups.values());
  const results: ImportResult[] = [];
  for (let i = 0; i < documents.length; i += DOCUMENTS_PER_REQUEST) {
    onProgress(i, documents.length);
    const part = documents.slice(i, i + DOCUMENTS_PER_REQUEST);
    try {
      const res = await api.post(spec.url, { rows: part.flat(), dryRun });
      results.push(...res.data.results);
    } catch (e: any) {
      if (dryRun) throw e;
      // Some of this part may have been saved before the connection broke.
      const message = `${e?.response?.data?.error || "No answer from the server."} Upload the same file again: anything already saved is skipped.`;
      results.push(...part.map((d) => ({ ref: String(d[0][spec.groupBy] ?? ""), rows: d.map((r) => r.row), status: "invalid" as const, message })));
    }
  }
  onProgress(documents.length, documents.length);
  return results;
}
