"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Lock, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import SearchAutocomplete from "@/components/ui/SearchAutocomplete";
import { useToast } from "@/context/ToastContext";
import { salesApi } from "@/lib/api";
import { StateSelect } from "@/lib/party-form";
import { matchesSearch } from "@/lib/search";

type Line = {
  key: string; id?: string; productId: string; productName: string; unit?: string | null; lotNumber?: string | null;
  quantity: string; discountPct: string; savedDiscount?: string; price: number | null; dispatchedQty: number;
};

const money = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const serverMessage = (error: any, fallback: string) => error?.response?.data?.message || error?.response?.data?.error || fallback;
const FIELD = "w-full h-10 px-3 text-sm rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-white/5 text-slate-800 dark:text-slate-100 outline-none focus:border-orange-500";
const LABEL = "block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1";

/** Edits a saved sale invoice. Prices, GST and totals always come from the server. */
export default function EditInvoiceModal({ invoiceId, products, onClose, onSaved }: {
  invoiceId: string | null;
  products: any[];
  onClose: () => void;
  onSaved: (id: string) => void | Promise<void>;
}) {
  const { showToast } = useToast();
  const [invoice, setInvoice] = useState<any>(null);
  const [loadError, setLoadError] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [linesTouched, setLinesTouched] = useState(false);
  const [form, setForm] = useState({ customerName: "", stateOfSupply: "", description: "", notes: "", termsAndConditions: "", roundOffEnabled: true });
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [problem, setProblem] = useState("");
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const newKey = useRef(0);

  useEffect(() => {
    setInvoice(null); setLoadError(""); setPreview(null); setProblem(""); setLinesTouched(false); setSearch("");
    if (!invoiceId) return;
    let live = true;
    salesApi.getInvoiceForEdit(invoiceId).then(({ data }) => {
      if (!live) return;
      setInvoice(data);
      setLines(data.items.map((l: any) => {
        const discount = String(Math.round((l.discountPct || 0) * 100) / 100);
        return { key: l.id, id: l.id, productId: l.productId, productName: l.productName, unit: l.unit, lotNumber: l.lotNumber, quantity: String(l.quantity), discountPct: discount, savedDiscount: discount, price: l.price, dispatchedQty: l.dispatchedQty };
      }));
      setForm({
        customerName: data.partyName || "", stateOfSupply: data.stateOfSupply || "", description: data.description || "",
        notes: data.notes || "", termsAndConditions: data.termsAndConditions || "", roundOffEnabled: data.roundOffEnabled,
      });
    }).catch((error) => { if (live) setLoadError(serverMessage(error, "Could not open this invoice.")); });
    return () => { live = false; };
  }, [invoiceId]);

  const payload = useMemo(() => {
    if (!invoice) return null;
    return {
      stamp: invoice.stamp,
      ...(linesTouched ? {
        items: lines.map((l) => ({
          ...(l.id ? { id: l.id } : { productId: l.productId }),
          quantity: Number(l.quantity),
          // Untouched discounts are left out: the saved one may have more decimals than shown.
          ...(l.discountPct !== "" && l.discountPct !== l.savedDiscount ? { discountPct: Number(l.discountPct) } : {}),
        })),
      } : {}),
      ...(!invoice.linesLocked && !invoice.counterBill ? { roundOffEnabled: form.roundOffEnabled, ...(form.stateOfSupply ? { stateOfSupply: form.stateOfSupply } : {}) } : {}),
      ...(invoice.partyNameEditable ? { customerName: form.customerName } : {}),
      ...(!invoice.counterBill ? { description: form.description } : {}),
      notes: form.notes, termsAndConditions: form.termsAndConditions,
    };
  }, [invoice, lines, linesTouched, form]);

  // Only these change the amounts, so typing a note asks the server nothing.
  const amountsKey = JSON.stringify([payload?.items, payload && "roundOffEnabled" in payload ? payload.roundOffEnabled : null]);
  const lineError = !lines.length
    ? "An invoice needs at least one product. To remove everything, cancel the invoice."
    : lines.some((l) => !(Number(l.quantity) > 0)) ? "Enter a quantity for every product." : "";

  const payloadRef = useRef(payload);
  payloadRef.current = payload;
  const roundOffChanged = !!invoice && form.roundOffEnabled !== invoice.roundOffEnabled;
  const needsPreview = !!invoice && (linesTouched || roundOffChanged);

  useEffect(() => {
    setProblem("");
    if (!invoiceId || !needsPreview || lineError) { setPreview(null); setChecking(false); return; }
    let live = true;
    setChecking(true);
    const timer = setTimeout(async () => {
      try {
        const { data } = await salesApi.previewInvoiceEdit(invoiceId, payloadRef.current);
        if (live) setPreview(data);
      } catch (error) {
        if (live) { setPreview(null); setProblem(serverMessage(error, "Could not check these changes.")); }
      } finally {
        if (live) setChecking(false);
      }
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [invoiceId, amountsKey, needsPreview, lineError]);

  const changeLine = (key: string, change: Partial<Line>) => {
    setLinesTouched(true);
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...change } : l)));
  };
  const addProduct = (p: any) => {
    setLinesTouched(true);
    setLines((all) => [...all, { key: `new-${++newKey.current}`, productId: p.id, productName: p.name, unit: p.unit, quantity: "1", discountPct: "", price: null, dispatchedQty: 0 }]);
    setSearch("");
  };

  const save = async () => {
    if (!invoiceId || !payload || saving) return;
    setSaving(true);
    try {
      await salesApi.updateInvoice(invoiceId, payload);
    } catch (error) {
      setProblem(serverMessage(error, "Could not save the invoice."));
      setSaving(false);
      return;
    }
    setSaving(false);
    showToast(`Invoice ${invoice.invoiceNum || ""} updated.`, "success");
    await onSaved(invoiceId);
  };

  const canEditLines = !!invoice && !invoice.linesLocked;
  const total = preview?.finalAmount ?? invoice?.finalAmount ?? 0;
  const message = (canEditLines && lineError) || problem;
  const matches = products.filter((p) => matchesSearch(search, p.name, p.sku)).slice(0, 30);
  const setField = (field: string) => (e: any) => setForm((f) => ({ ...f, [field]: e.target.value }));

  return (
    <Modal
      isOpen={!!invoiceId}
      onClose={() => { if (!saving) onClose(); }}
      title={invoice?.invoiceNum ? `Edit Invoice ${invoice.invoiceNum}` : "Edit Invoice"}
      size="xl"
      footer={
        <div className="flex w-full items-center justify-end gap-3">
          <button type="button" onClick={onClose} disabled={saving} className="h-10 px-4 text-sm font-semibold rounded-xl border border-slate-300 dark:border-white/10 text-slate-600 dark:text-slate-300">Close</button>
          <button type="button" onClick={save} disabled={!invoice || saving || checking || !!message} className="h-10 px-5 text-sm font-semibold rounded-xl bg-[#f58220] hover:bg-[#e8740e] text-white disabled:opacity-50 inline-flex items-center gap-2">
            {saving && <Loader2 size={14} className="animate-spin" />}{saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      }
    >
      {loadError ? <p role="alert" className="text-sm text-rose-600">{loadError}</p> : !invoice ? (
        <div className="py-16 flex justify-center text-slate-400"><Loader2 className="animate-spin" aria-label="Loading invoice" /></div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="edit-invoice-party" className={LABEL}>Party</label>
              <input id="edit-invoice-party" value={form.customerName} onChange={setField("customerName")} disabled={!invoice.partyNameEditable} className={`${FIELD} disabled:opacity-70 disabled:bg-slate-50 dark:disabled:bg-white/5`} />
              {!invoice.partyNameEditable && <p className="mt-1 text-xs text-slate-400">To bill another party, duplicate this invoice and cancel it.</p>}
            </div>
            {!invoice.counterBill && canEditLines && (
              <label className="block"><span className={LABEL}>Place of Supply (GST)</span>
                <StateSelect value={form.stateOfSupply} onChange={(v) => setForm((f) => ({ ...f, stateOfSupply: v }))} className={FIELD} />
              </label>
            )}
          </div>

          {invoice.linesLocked && (
            <p className="flex items-start gap-2 text-sm rounded-xl p-3 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300">
              <Lock size={15} className="mt-0.5 shrink-0" /><span>{invoice.linesLocked} You can still edit the notes and terms.</span>
            </p>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 dark:bg-white/5 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">Product</th><th className="px-3 py-2 text-left w-28">Qty</th>
                  <th className="px-3 py-2 text-right">Price</th><th className="px-3 py-2 text-left w-24">Disc %</th>
                  <th className="px-3 py-2 text-right">GST</th><th className="px-3 py-2 text-right">Amount</th><th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => {
                  const priced = preview?.items?.length === lines.length ? preview.items[i] : null;
                  const saved = !linesTouched ? invoice.items[i] : null;
                  const price = priced?.price ?? l.price;
                  return (
                    <tr key={l.key} className="border-t border-slate-100 dark:border-white/5">
                      <td className="px-3 py-2">
                        <span className="font-medium text-slate-800 dark:text-slate-100">{l.productName}</span>
                        <span className="block text-xs text-slate-400">
                          {[l.unit && l.unit !== "NONE" ? l.unit : "", l.lotNumber ? `Lot ${l.lotNumber}` : "", l.dispatchedQty > 0 ? `${l.dispatchedQty} already dispatched` : ""].filter(Boolean).join(" · ")}
                        </span>
                      </td>
                      <td className="px-3 py-2"><input type="number" min="0" step="any" aria-label={`Quantity of ${l.productName}`} value={l.quantity} disabled={!canEditLines} onChange={(e) => changeLine(l.key, { quantity: e.target.value })} className={`${FIELD} h-9 disabled:opacity-70`} /></td>
                      <td className="px-3 py-2 text-right tabular-nums">{price == null ? "—" : money(price)}</td>
                      <td className="px-3 py-2"><input type="number" min="0" max="100" step="any" aria-label={`Discount of ${l.productName}`} value={l.discountPct} placeholder={priced ? String(Math.round(priced.discountPct * 100) / 100) : ""} disabled={!canEditLines} onChange={(e) => changeLine(l.key, { discountPct: e.target.value })} className={`${FIELD} h-9 disabled:opacity-70`} /></td>
                      <td className="px-3 py-2 text-right tabular-nums">{priced ? money(priced.taxAmount) : saved?.taxAmount != null ? money(saved.taxAmount) : "—"}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">{priced ? money(priced.totalAmount) : saved?.totalAmount != null ? money(saved.totalAmount) : "—"}</td>
                      <td className="px-1 py-2">
                        {canEditLines && !(l.dispatchedQty > 0) && (
                          <button type="button" aria-label={`Remove ${l.productName}`} onClick={() => { setLinesTouched(true); setLines((all) => all.filter((x) => x.key !== l.key)); }} className="p-2 text-slate-400 hover:text-rose-600"><Trash2 size={15} /></button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {canEditLines && (
            <SearchAutocomplete
              label="Add product" showLabel value={search} onInputChange={setSearch} options={matches} getOptionKey={(p: any) => p.id}
              renderOption={(p: any) => <span className="flex justify-between gap-3"><span>{p.name}</span><span className="text-xs text-slate-400">{p.sku}</span></span>}
              onSelect={addProduct} placeholder="Search a product to add"
            />
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-3">
              {!invoice.counterBill && <div><label htmlFor="edit-invoice-description" className={LABEL}>Description</label><input id="edit-invoice-description" value={form.description} onChange={setField("description")} className={FIELD} /></div>}
              <div><label htmlFor="edit-invoice-notes" className={LABEL}>Notes</label><textarea id="edit-invoice-notes" rows={2} value={form.notes} onChange={setField("notes")} className={`${FIELD} h-auto py-2`} /></div>
              <div><label htmlFor="edit-invoice-terms" className={LABEL}>Terms &amp; Conditions</label><textarea id="edit-invoice-terms" rows={2} value={form.termsAndConditions} onChange={setField("termsAndConditions")} className={`${FIELD} h-auto py-2`} /></div>
            </div>
            <dl className="text-sm space-y-2 rounded-xl bg-slate-50 dark:bg-white/5 p-4 self-start">
              {canEditLines && !invoice.counterBill && (
                <label className="flex items-center justify-between gap-2 cursor-pointer"><span>Round off to the rupee</span>
                  <input type="checkbox" checked={form.roundOffEnabled} onChange={(e) => setForm((f) => ({ ...f, roundOffEnabled: e.target.checked }))} className="accent-orange-500 w-4 h-4" /></label>
              )}
              {preview && Math.abs(total - invoice.finalAmount) >= 0.01 && <div className="flex justify-between text-slate-500"><dt>Old total</dt><dd className="tabular-nums line-through">{money(invoice.finalAmount)}</dd></div>}
              <div className="flex justify-between font-bold text-base"><dt>Total</dt><dd className="tabular-nums" data-testid="edit-invoice-total">{checking ? "Checking..." : money(total)}</dd></div>
              <div className="flex justify-between text-slate-500"><dt>Received</dt><dd className="tabular-nums">{money(invoice.received)}</dd></div>
              <div className="flex justify-between font-semibold"><dt>Balance</dt><dd className="tabular-nums">{money(invoice.markedPaid ? 0 : Math.max(0, total - invoice.received))}</dd></div>
            </dl>
          </div>

          {message && <p role="alert" className="text-sm rounded-xl p-3 bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300">{message}</p>}
        </div>
      )}
    </Modal>
  );
}
