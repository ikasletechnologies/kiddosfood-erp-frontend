"use client";
import { useRef, useState } from "react";
import { clsx } from "clsx";
import { Download, Loader2, UploadCloud } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { downloadTemplate, ImportResult, ImportRow, ImportSpec, MAX_IMPORT_ROWS, readImportFile, sendImport } from "@/lib/bulk-import";

const STATUS: Record<ImportResult["status"], { label: string; className: string }> = {
  ready: { label: "Ready", className: "text-emerald-600 dark:text-emerald-400" },
  created: { label: "Imported", className: "text-emerald-600 dark:text-emerald-400" },
  duplicate: { label: "Skipped", className: "text-amber-600 dark:text-amber-400" },
  invalid: { label: "Error", className: "text-rose-600 dark:text-rose-400" },
};

/** Format guide → upload → check (nothing saved) → import. */
export default function BulkImportModal({ spec, onClose, onImported }: { spec: ImportSpec; onClose: () => void; onImported: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [results, setResults] = useState<ImportResult[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const count = (status: ImportResult["status"]) => (results || []).filter((r) => r.status === status).length;
  const plural = (n: number) => `${n} ${spec.noun}${n === 1 ? "" : "s"}`;
  const ready = count("ready");

  const reset = () => { setFileName(""); setRows([]); setResults(null); setSaved(false); setError(""); };

  const check = async (file: File | undefined) => {
    if (!file || busy) return;
    reset();
    setFileName(file.name);
    setBusy("Checking the file...");
    try {
      const read = readImportFile(await file.arrayBuffer(), file.name, spec);
      setRows(read);
      setResults(await sendImport(spec, read, true, (done, total) => setBusy(`Checking ${done} of ${plural(total)}...`)));
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || "Could not check that file.");
    } finally {
      setBusy(null);
    }
  };

  const importReady = async () => {
    if (busy || !results) return;
    const wanted = new Set(results.filter((r) => r.status === "ready").flatMap((r) => r.rows));
    setBusy("Importing...");
    const done = await sendImport(spec, rows.filter((r) => wanted.has(r.row)), false, (n, total) => setBusy(`Imported ${n} of ${plural(total)}...`));
    setResults([...done, ...results.filter((r) => r.status !== "ready")]);
    setSaved(true);
    setBusy(null);
    onImported();
  };

  const secondary = "px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50";
  const primary = "px-4 py-2 text-xs font-semibold rounded-xl bg-[#f58220] hover:bg-[#e8740e] text-white disabled:opacity-50";

  return (
    <Modal
      isOpen
      onClose={() => { if (!busy) onClose(); }}
      title={spec.title}
      size="xl"
      footer={
        <div className="flex flex-wrap justify-end gap-2 w-full">
          {results && <button type="button" className={secondary} disabled={!!busy} onClick={reset}>Choose another file</button>}
          <button type="button" className={secondary} disabled={!!busy} onClick={onClose}>{saved ? "Close" : "Cancel"}</button>
          {results && !saved && <button type="button" className={primary} disabled={!!busy || !ready} onClick={importReady}>Import {plural(ready)}</button>}
        </div>
      }
    >
      <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" aria-label="Import file" onChange={(e) => { check(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="space-y-4 text-xs text-slate-600 dark:text-slate-300">
        {busy && <p role="status" className="flex items-center gap-2 font-semibold"><Loader2 size={14} className="animate-spin text-[#f58220]" /> {busy} Keep this window open.</p>}
        {error && <p role="alert" className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold">{fileName}: {error}</p>}

        {!results ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/20">
              <p><b>1.</b> Download the template. <b>2.</b> Fill the <b>Data</b> sheet. <b>3.</b> Upload it here. Nothing is saved until you confirm.</p>
              <button type="button" onClick={() => downloadTemplate(spec)} className={clsx(primary, "flex items-center gap-1.5")}><Download size={14} /> Download Template</button>
            </div>

            <button
              type="button"
              disabled={!!busy}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); check(e.dataTransfer.files?.[0]); }}
              className="w-full border-2 border-dashed border-slate-200 dark:border-white/10 hover:border-[#f58220] rounded-2xl p-6 text-center disabled:opacity-50"
            >
              <UploadCloud size={32} className="mx-auto text-slate-400 mb-2" />
              <span className="block text-sm font-bold text-slate-800 dark:text-slate-200">Click to choose a file, or drop it here</span>
              <span className="block mt-1 text-slate-400">Excel (.xlsx, .xls) or CSV (.csv) · up to {MAX_IMPORT_ROWS} rows · 5 MB</span>
            </button>

            <ul className="list-disc pl-4 space-y-1">{spec.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            {spec.link && <a href={spec.link.href} className="inline-block font-semibold text-[#f58220] hover:underline">{spec.link.text}</a>}

            <div className="border border-slate-200 dark:border-white/10 rounded-xl overflow-auto max-h-[38vh]">
              <table className="w-full">
                <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 text-left">
                  <tr><th className="px-3 py-2">Column</th><th className="px-3 py-2">Needed?</th><th className="px-3 py-2">What to enter</th></tr>
                </thead>
                <tbody>
                  {spec.columns.map((c) => (
                    <tr key={c.key} className="border-t border-slate-100 dark:border-white/5">
                      <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">{c.label}</td>
                      <td className={clsx("px-3 py-2", c.required ? "text-rose-600 dark:text-rose-400 font-semibold" : "text-slate-400")}>{c.required ? "Required" : "Optional"}</td>
                      <td className="px-3 py-2">{c.help}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {saved ? `${plural(count("created"))} imported` : `${plural(ready)} ready`} · {count("duplicate")} already in the ERP · {count("invalid")} with errors
            </p>
            {!saved && <p>{fileName}: nothing is saved yet.{count("invalid") > 0 && " Those with errors are left out; correct the file and upload it again to add them."}</p>}
            <div className="border border-slate-200 dark:border-white/10 rounded-xl overflow-auto max-h-[50vh]">
              <table className="w-full">
                <thead className="bg-slate-50 dark:bg-slate-900 sticky top-0 text-left">
                  <tr><th className="px-3 py-2">Rows</th><th className="px-3 py-2">{spec.columns.find((c) => c.key === spec.groupBy)?.label}</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Details</th></tr>
                </thead>
                <tbody>
                  {results.map((r) => (
                    <tr key={r.rows.join()} className="border-t border-slate-100 dark:border-white/5 align-top">
                      <td className="px-3 py-2 text-slate-400">{r.rows.length > 1 ? `${r.rows[0]}–${r.rows[r.rows.length - 1]}` : r.rows[0]}</td>
                      <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">{r.ref || "—"}</td>
                      <td className={clsx("px-3 py-2 font-bold", STATUS[r.status].className)}>{STATUS[r.status].label}</td>
                      <td className="px-3 py-2">
                        {r.summary}{r.total !== undefined && ` · total ₹${r.total.toFixed(2)}`}
                        {r.message && <span className={clsx("block", STATUS[r.status].className)}>{r.message}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
