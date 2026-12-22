"use client";

// HSN code and GST rate of every item in one table. Type in the table, or
// download the list to Excel, fill it and upload it: the upload only fills the
// table, and nothing is stored until Save.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { AlertTriangle, Download, Loader2, RefreshCw, Save, Search, Upload } from "lucide-react";
import { clsx } from "clsx";
import { gstDetailsApi } from "@/lib/api/inventory.api";
import { useToast } from "@/context/ToastContext";
import { matchesSearch } from "@/lib/search";
import { GstEdit, GstEdits, GstItem, hsnError, ITEM_GST_RATES, readSheet, realEdit, SHEET_HEADERS } from "@/lib/hsn-gst";

const CATEGORY_LABEL: Record<string, string> = { FINISHED_GOOD: "Finished Goods", SEMI_FINISHED: "Semi-Finished", RAW_MATERIAL: "Raw Materials" };
const INPUT = "border border-gray-300 dark:border-white/10 rounded-xl px-3 py-2 text-xs text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-[#13151f]";
const BUTTON = "inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-gray-300 dark:border-white/10 text-xs font-bold text-gray-700 dark:text-slate-200 bg-white dark:bg-card hover:bg-gray-50 dark:hover:bg-white/5 disabled:opacity-50";
const PAGE = 100;

export default function HsnGstClient() {
  const { showToast } = useToast();
  const [items, setItems] = useState<GstItem[]>([]);
  const [edits, setEdits] = useState<GstEdits>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("FINISHED_GOOD");
  const [show, setShow] = useState<"ALL" | "MISSING" | "CHANGED">("ALL");
  const [limit, setLimit] = useState(PAGE);
  const [problems, setProblems] = useState<string[]>([]);
  const [aboveMrp, setAboveMrp] = useState<string[]>([]);
  const [hsnNames, setHsnNames] = useState<Map<string, string> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await gstDetailsApi.getAll();
      setItems(Array.isArray(res.data) ? res.data : []);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  // The official code list, to show what a typed code means.
  useEffect(() => {
    import("@/lib/data/hsn_all.json").then(m => setHsnNames(new Map((m.default as { hsn: string; description: string }[]).map(h => [h.hsn, h.description])))).catch(() => {});
  }, []);

  const change = (item: GstItem, edit: GstEdit) => setEdits(prev => {
    const { [item.sku]: before, ...rest } = prev;
    const next = realEdit(item, { ...before, ...edit });
    return next ? { ...rest, [item.sku]: next } : rest;
  });

  const inCategory = useMemo(() => items.filter(i => category === "ALL" || i.category === category), [items, category]);
  const rows = useMemo(() => inCategory.filter(i =>
    (show === "ALL" || (show === "MISSING" ? !i.hsnCode : !!edits[i.sku])) && matchesSearch(search, i.name, i.sku, i.hsnCode)
  ), [inCategory, show, edits, search]);
  const missing = inCategory.filter(i => !i.hsnCode).length;
  const changedCount = Object.keys(edits).length;
  const badHsn = Object.values(edits).filter(e => e.hsnCode !== undefined && hsnError(e.hsnCode)).length;
  useEffect(() => { setLimit(PAGE); }, [search, category, show]);

  const download = () => {
    const sheet = XLSX.utils.aoa_to_sheet([SHEET_HEADERS, ...rows.map(i => [i.sku, i.name, CATEGORY_LABEL[i.category] || i.category, edits[i.sku]?.hsnCode ?? i.hsnCode, edits[i.sku]?.gstRate ?? i.gstRate])]);
    sheet["!cols"] = [{ wch: 22 }, { wch: 40 }, { wch: 16 }, { wch: 12 }, { wch: 8 }];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "HSN and GST");
    XLSX.writeFile(book, "hsn-gst-list.xlsx");
  };

  const upload = async (file?: File) => {
    if (!file) return;
    try {
      const book = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheet = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets[book.SheetNames[0]], { defval: "" });
      const read = readSheet(sheet, items);
      const count = Object.keys(read.edits).length;
      setProblems(read.problems);
      setEdits(prev => ({ ...prev, ...read.edits }));
      if (count) { setCategory("ALL"); setSearch(""); setShow("CHANGED"); }
      showToast(count ? `${count} items changed by the file. Check them, then Save.` : "The file changes nothing.", count ? "success" : "info");
    } catch {
      showToast("Could not read that file. Use the downloaded .xlsx or a .csv.", "error");
    }
  };

  const save = async () => {
    if (saving || !changedCount) return;
    if (badHsn) { showToast(`Correct ${badHsn} HSN code${badHsn === 1 ? "" : "s"} first`, "error"); setCategory("ALL"); setShow("CHANGED"); return; }
    setSaving(true);
    try {
      const res = await gstDetailsApi.save(Object.entries(edits).map(([sku, edit]) => ({ sku, ...edit })));
      showToast(`${res.data?.updated ?? changedCount} items saved`, "success");
      setAboveMrp(res.data?.aboveMrp || []);
      setEdits({});
      setProblems([]);
      setShow("ALL");
      await load();
    } catch (e: any) {
      showToast(e?.response?.data?.error || "Could not save. Nothing was changed.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-gray-900 dark:text-white">HSN & GST Rates</h1>
          <p className="text-xs text-gray-500 dark:text-slate-400">New bills use these values. Bills already saved keep the tax they were charged.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BUTTON} onClick={download} disabled={!rows.length}><Download size={14} /> Download Excel</button>
          <button type="button" className={BUTTON} onClick={() => fileRef.current?.click()} disabled={!items.length}><Upload size={14} /> Upload Excel</button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" aria-label="HSN and GST file" className="hidden" onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; upload(file); }} />
          <button type="button" onClick={save} disabled={!changedCount || saving} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#f58220] hover:bg-[#e8740e] text-white text-xs font-bold disabled:opacity-50">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save{changedCount ? ` (${changedCount})` : ""}
          </button>
        </div>
      </div>

      {problems.length > 0 && (
        <div role="alert" className="rounded-xl border border-rose-200 dark:border-rose-500/20 bg-rose-50 dark:bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
          <p className="font-bold">{problems.length} row{problems.length === 1 ? " was" : "s were"} not used from the file:</p>
          <ul className="mt-1 max-h-40 overflow-y-auto list-disc pl-4">{problems.map(p => <li key={p}>{p}</li>)}</ul>
        </div>
      )}
      {aboveMrp.length > 0 && (
        <div role="alert" className="rounded-xl border border-amber-200 dark:border-amber-500/20 bg-amber-50 dark:bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
          <p className="font-bold flex items-center gap-1.5"><AlertTriangle size={13} /> Customer price with the new GST is above the MRP. Correct these in Set Price:</p>
          <p className="mt-1">{aboveMrp.join(", ")}</p>
        </div>
      )}

      <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 p-3 border-b border-gray-100 dark:border-white/5">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search item, SKU or HSN" className={clsx(INPUT, "w-full pl-9")} />
          </div>
          <select aria-label="Category" value={category} onChange={e => setCategory(e.target.value)} className={INPUT}>
            <option value="ALL">All categories</option>
            {Object.entries(CATEGORY_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Show" value={show} onChange={e => setShow(e.target.value as typeof show)} className={INPUT}>
            <option value="ALL">All items ({inCategory.length})</option>
            <option value="MISSING">HSN missing ({missing})</option>
            <option value="CHANGED">Not saved yet</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">
              <tr><th className="px-4 py-2.5">Item</th><th className="px-4 py-2.5">Category</th><th className="px-4 py-2.5 w-72">HSN code</th><th className="px-4 py-2.5 w-32">GST</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-white/5">
              {loading && !items.length ? (
                <tr><td colSpan={4} className="py-12 text-center text-gray-400"><Loader2 size={16} className="inline animate-spin mr-2" />Loading items…</td></tr>
              ) : failed ? (
                <tr><td colSpan={4} className="py-12 text-center text-rose-600">Items are unavailable right now. <button type="button" onClick={load} className="font-bold underline inline-flex items-center gap-1"><RefreshCw size={12} /> Retry</button></td></tr>
              ) : !rows.length ? (
                <tr><td colSpan={4} className="py-12 text-center text-gray-400">No items match.</td></tr>
              ) : rows.slice(0, limit).map(item => {
                const edit = edits[item.sku] || {};
                const hsn = edit.hsnCode ?? item.hsnCode;
                const rate = edit.gstRate ?? item.gstRate;
                const error = edit.hsnCode !== undefined ? hsnError(edit.hsnCode) : "";
                const meaning = hsn && hsnNames && !error ? hsnNames.get(hsn) : undefined;
                return (
                  <tr key={item.sku} className={clsx(edits[item.sku] && "bg-orange-50/60 dark:bg-orange-500/5")}>
                    <td className="px-4 py-2.5"><p className="font-semibold text-gray-900 dark:text-white">{item.name}</p><p className="font-mono text-[10px] text-gray-400">{item.sku}</p></td>
                    <td className="px-4 py-2.5 text-gray-500 dark:text-slate-400">{CATEGORY_LABEL[item.category] || item.category}</td>
                    <td className="px-4 py-2.5">
                      <input aria-label={`HSN code of ${item.name} ${item.sku}`} inputMode="numeric" maxLength={8} value={hsn} placeholder="Not set" aria-invalid={!!error}
                        onChange={e => change(item, { hsnCode: e.target.value.replace(/\D/g, "") })}
                        className={clsx(INPUT, "w-28 font-mono", error && "!border-rose-500")} />
                      {error ? <p className="mt-1 text-[10px] text-rose-600">{error}</p>
                        : meaning ? <p className="mt-1 text-[10px] text-gray-400 line-clamp-2" title={meaning}>{meaning}</p>
                        : hsn && hsnNames ? <p className="mt-1 text-[10px] text-amber-600">Not in the HSN list. Check the code.</p> : null}
                    </td>
                    <td className="px-4 py-2.5">
                      <select aria-label={`GST rate of ${item.name} ${item.sku}`} value={rate} onChange={e => change(item, { gstRate: Number(e.target.value) })} className={INPUT}>
                        {!ITEM_GST_RATES.includes(rate) && <option value={rate}>{rate}%</option>}
                        {ITEM_GST_RATES.map(r => <option key={r} value={r}>{r}%</option>)}
                      </select>
                      {edit.gstRate !== undefined && <p className="mt-1 text-[10px] text-gray-400">Was {item.gstRate}%</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length > limit && (
          <button type="button" onClick={() => setLimit(l => l + PAGE)} className="w-full py-3 text-xs font-bold text-[#f58220] border-t border-gray-100 dark:border-white/5">Show more ({rows.length - limit} left)</button>
        )}
      </div>
    </div>
  );
}
