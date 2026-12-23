import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

const mocks = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("@/lib/api/base", () => ({ default: { post: mocks.post } }));
import BulkImportModal from "../BulkImportModal";
import { ImportSpec, readImportFile, RECIPE_IMPORT, SALES_INVOICE_IMPORT, sendImport } from "@/lib/bulk-import";

const bytes = (csv: string) => new TextEncoder().encode(csv).buffer as ArrayBuffer;
const sheet = (spec: ImportSpec, rows: any[][]) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([spec.columns.map((c) => c.label), ...rows]), "Data");
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
};
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("reading an import file", () => {
  it("reads Indian dates the same from CSV text and from an Excel date cell", () => {
    const csv = readImportFile(bytes("Bill No,Date,Customer,SKU,Qty\nOLD-1,05/12/2026,Ravi,FG-1,2\n"), "a.csv", SALES_INVOICE_IMPORT);
    expect(csv).toEqual([{ row: 2, invoiceNo: "OLD-1", invoiceDate: "2026-12-05", partyName: "Ravi", sku: "FG-1", quantity: "2" }]);
    const serial = 46361; // 5 Dec 2026
    const xlsx = readImportFile(sheet(SALES_INVOICE_IMPORT, [["OLD-1", serial, "", "Ravi", "", "", "FG-1", 2]]), "a.xlsx", SALES_INVOICE_IMPORT);
    expect(xlsx[0].invoiceDate).toBe("2026-12-05");
  });

  it("ignores the template's sample rows and blank rows, and keeps real row numbers", () => {
    for (const spec of [SALES_INVOICE_IMPORT, RECIPE_IMPORT]) {
      const samples = spec.samples.map((s) => spec.columns.map((c) => s[c.key] ?? ""));
      expect(() => readImportFile(sheet(spec, samples), "t.xlsx", spec)).toThrow(/No rows to import/);
      const mine = spec.columns.map((c) => (c.key === spec.groupBy ? "MINE" : ""));
      expect(readImportFile(sheet(spec, [...samples, [], mine]), "t.xlsx", spec)).toEqual([{ row: 6, [spec.groupBy]: "MINE" }]);
    }
  });

  it("names a missing column and refuses other file types", () => {
    expect(() => readImportFile(bytes("Invoice No,SKU\nA,B\n"), "a.csv", SALES_INVOICE_IMPORT)).toThrow("Column missing: Quantity");
    expect(() => readImportFile(bytes("x"), "a.pdf", SALES_INVOICE_IMPORT)).toThrow(/Excel/);
  });

  it("never splits one invoice over two requests", async () => {
    mocks.post.mockResolvedValue({ data: { results: [] } });
    const rows = Array.from({ length: 50 }, (_, i) => ({ row: i + 2, invoiceNo: `N${i % 25}` }));
    await sendImport(SALES_INVOICE_IMPORT, rows, true, () => {});
    const sent = mocks.post.mock.calls.map((c) => Array.from(new Set<string>(c[1].rows.map((r: any) => r.invoiceNo))));
    expect(sent.map((s) => s.length)).toEqual([20, 5]);
    expect(sent[0].some((n) => sent[1].includes(n))).toBe(false);
  });
});

it("shows the format, checks the file, then imports only what is ready", async () => {
  const onImported = vi.fn();
  const { container } = render(<BulkImportModal spec={SALES_INVOICE_IMPORT} onClose={() => {}} onImported={onImported} />);
  expect(screen.getByText(/Excel \(\.xlsx, \.xls\) or CSV/)).toBeVisible();
  expect(screen.getByRole("button", { name: /Download Template/ })).toBeVisible();
  expect(container.ownerDocument.body.textContent).toContain("Repeat it on every item row");

  mocks.post.mockResolvedValueOnce({ data: { results: [
    { ref: "OLD-1", rows: [2, 3], status: "ready", summary: "Ravi · 2 items", total: 325 },
    { ref: "OLD-2", rows: [4], status: "invalid", message: 'Row 4: no finished good with SKU "NOPE".' },
  ] } });
  const file = new File([], "bills.csv");
  Object.defineProperty(file, "arrayBuffer", { value: async () => bytes("Invoice No,SKU,Quantity\nOLD-1,A,1\nOLD-1,B,1\nOLD-2,NOPE,1\n") });
  fireEvent.change(screen.getByLabelText("Import file"), { target: { files: [file] } });
  expect(await screen.findByText(/no finished good with SKU/)).toBeVisible();
  expect(mocks.post.mock.calls[0][1].dryRun).toBe(true);

  mocks.post.mockResolvedValueOnce({ data: { results: [{ ref: "OLD-1", rows: [2, 3], status: "created", total: 325 }] } });
  fireEvent.click(screen.getByRole("button", { name: "Import 1 invoice" }));
  expect(await screen.findByText(/1 invoice imported/)).toBeVisible();
  const [, body] = mocks.post.mock.calls[1];
  expect([body.dryRun, body.rows.map((r: any) => r.row)]).toEqual([false, [2, 3]]);
  await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("button", { name: /^Import 1/ })).toBeNull();
});
