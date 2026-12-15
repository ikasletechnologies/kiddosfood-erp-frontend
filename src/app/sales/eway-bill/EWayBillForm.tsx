"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2, Loader2, Search, FileText, Truck, Package, AlertTriangle, CheckCircle2, Info, Home, ChevronRight, Save, FileCheck2, Building2 } from "lucide-react";
import { clsx } from "clsx";
import { ewayBillApi } from "@/lib/api";
import { useToast } from "@/context/ToastContext";

import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import {
  S, GST_STATES, UQC_OPTIONS, TRANSACTION_TYPES, SOURCE_LABELS, Masters,
  round2, previewValidUntil, apiError,
} from "./ewaybill-ui";
import { searchParam } from "@/lib/search";

interface FormItem {
  key: string;
  productName: string;
  productDesc: string;
  hsnCode: string;
  quantity: number;
  qtyUnit: string;
  taxableAmount: number;
  gstRate: number;
  cessRate: number;
}

const blankItem = (): FormItem => ({
  key: Math.random().toString(36).slice(2), productName: "", productDesc: "", hsnCode: "",
  quantity: 1, qtyUnit: "NOS", taxableAmount: 0, gstRate: 5, cessRate: 0,
});

const toFormItems = (items: any[] = []): FormItem[] =>
  items.map((i) => ({
    key: Math.random().toString(36).slice(2),
    productName: i.productName || "",
    productDesc: i.productDesc || "",
    hsnCode: i.hsnCode || "",
    quantity: Number(i.quantity) || 0,
    qtyUnit: i.qtyUnit ?? "",
    taxableAmount: Number(i.taxableAmount) || 0,
    gstRate: Number(i.igstRate) || (Number(i.cgstRate) || 0) + (Number(i.sgstRate) || 0),
    cessRate: Number(i.cessRate) || 0,
  }));

const dateInput = (d?: string | Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");

function emptyForm(consignor: any) {
  return {
    sourceType: "MANUAL", sourceId: "",
    supplyType: "O", subSupplyType: "1", subSupplyDesc: "", docType: "INV", docNo: "", docDate: dateInput(new Date()),
    transactionType: "1",
    fromGstin: consignor?.fromGstin || "", fromTradeName: consignor?.fromTradeName || "", fromAddr1: consignor?.fromAddr1 || "",
    fromAddr2: "", fromPlace: consignor?.fromPlace || "", fromPincode: consignor?.fromPincode || "",
    fromStateCode: consignor?.fromStateCode ? String(consignor.fromStateCode) : "", actFromStateCode: consignor?.actFromStateCode ? String(consignor.actFromStateCode) : "",
    toGstin: "URP", toTradeName: "", toAddr1: "", toAddr2: "", toPlace: "", toPincode: "", toStateCode: "", actToStateCode: "",
    otherValue: 0,
    transMode: "1", transDistance: 0, vehicleType: "R", vehicleNo: "", transporterId: "", transporterName: "", transDocNo: "", transDocDate: "",
    notes: "", gstInterState: undefined as boolean | undefined,
  };
}

type FormState = ReturnType<typeof emptyForm>;

function fromRecord(r: any): FormState {
  const s = (v: any) => (v === null || v === undefined ? "" : String(v));
  return {
    sourceType: r.sourceType || "MANUAL", sourceId: s(r.sourceId),
    supplyType: r.supplyType || "O", subSupplyType: s(r.subSupplyType) || "1", subSupplyDesc: s(r.subSupplyDesc),
    docType: r.docType || "INV", docNo: s(r.docNo), docDate: dateInput(r.docDate), transactionType: s(r.transactionType) || "1",
    fromGstin: s(r.fromGstin), fromTradeName: s(r.fromTradeName), fromAddr1: s(r.fromAddr1), fromAddr2: s(r.fromAddr2),
    fromPlace: s(r.fromPlace), fromPincode: s(r.fromPincode), fromStateCode: s(r.fromStateCode), actFromStateCode: s(r.sourceType === "SALE_INVOICE" ? r.actFromStateCode : r.actFromStateCode || r.fromStateCode),
    toGstin: s(r.toGstin) || "URP", toTradeName: s(r.toTradeName), toAddr1: s(r.toAddr1), toAddr2: s(r.toAddr2),
    toPlace: s(r.toPlace), toPincode: s(r.toPincode), toStateCode: s(r.toStateCode), actToStateCode: s(r.sourceType === "SALE_INVOICE" ? r.actToStateCode : r.actToStateCode || r.toStateCode),
    otherValue: Number(r.otherValue) || 0,
    transMode: s(r.transMode), transDistance: Number(r.transDistance) || 0, vehicleType: r.vehicleType || "R",
    vehicleNo: s(r.vehicleNo), transporterId: s(r.transporterId), transporterName: s(r.transporterName),
    transDocNo: s(r.transDocNo), transDocDate: dateInput(r.transDocDate), notes: s(r.notes),
    gstInterState: r.sourceType === "SALE_INVOICE" ? r.gstInterState ?? (r.igstValue != null ? r.igstValue > 0 : undefined) : undefined,
  };
}

interface Props {
  masters: Masters;
  editing?: any | null;
  initialInvoiceId?: string;
  onExisting?: (id:string)=>void;
  onCancel: () => void;
  onSaved: (row: any) => void;
}

export default function EWayBillForm({ masters, editing, initialInvoiceId, onExisting, onCancel, onSaved }: Props) {
  const { showToast } = useToast();
  const [form, setForm] = useState<FormState>(() => (editing ? fromRecord(editing) : {...emptyForm(masters.consignor),sourceType:"SALE_INVOICE"}));
  const [items, setItems] = useState<FormItem[]>(() => (editing ? toFormItems(editing.items) : [blankItem()]));
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [activeStep,setActiveStep] = useState(0);

  // Source picker (create only)
  const [sourceTab, setSourceTab] = useState<string>(editing ? editing.sourceType : "SALE_INVOICE");
  const [sources, setSources] = useState<any[]>([]);
  const [sourceSearch, setSourceSearch] = useState("");
  // Trimmed key: trailing spaces / re-typing the same text don't refetch.
  const sourceSearchKey = searchParam(sourceSearch) ?? "";
  const [loadingSources, setLoadingSources] = useState(false);
  const [prefilling, setPrefilling] = useState<string | null>(null);
  const prefillVersion = useRef(0);

  const [warnings,setWarnings] = useState<string[]>([]);
  const [sourceSummary,setSourceSummary] = useState<any>(null);
  const [notice,setNotice] = useState('');
  const savedId = useRef<string | null>(editing?.id || null);
  const serialise = (f:FormState, list:FormItem[]) => JSON.stringify({form:f,items:list.map(({key,...item})=>item)});
  const baseline = useRef(serialise(form,items));
  const latestDraft = useRef(serialise(form,items));
  latestDraft.current = serialise(form,items);
  const dirty = serialise(form,items) !== baseline.current;
  const canDiscard = () => !dirty || window.confirm('Discard unsaved E-Way Bill changes and change source?');
  const cancelDraft = () => { if(canDiscard()) onCancel(); };
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    if (editing || sourceTab === "MANUAL") return;
    let stale=false;
    const t = setTimeout(async () => {
      setLoadingSources(true);
      try {
        const res = await ewayBillApi.getSources(sourceTab, sourceSearchKey || undefined);
        if(!stale) setSources(res.data || []);
      } catch (e) {
        showToast(apiError(e, "Failed to load documents"), "error");
      } finally {
        if(!stale) setLoadingSources(false);
      }
    }, 250);
    return () => {stale=true;clearTimeout(t);};
  }, [sourceTab, sourceSearchKey, editing]);

  const pickSource = async (doc: any, type=sourceTab, initial=false) => {
    if(!initial && !canDiscard()) return;
    const startingDraft=latestDraft.current;
    const version=++prefillVersion.current;
    setPrefilling(doc.id);
    try {
      const res = await ewayBillApi.prefill(type, doc.id);
      if(version !== prefillVersion.current) return;
      if(latestDraft.current !== startingDraft && !window.confirm('Replace the changes made while loading with the selected document?')) return;
      const p = res.data;
      const nextForm=fromRecord(p), nextItems=p.items?.length ? toFormItems(p.items) : [blankItem()];
      baseline.current=serialise(nextForm,nextItems); savedId.current=null;
      setForm(nextForm);setItems(nextItems);setSourceTab(type);
      setWarnings(p.warnings || []);setSourceSummary(p.sourceSummary || null);setNotice('');
      setErrors([]);
      showToast(`Loaded ${SOURCE_LABELS[type]} ${p.docNo}`, "success");
    } catch (e) {
      showToast(apiError(e, "Could not load document"), "error");
    } finally {
      if(version === prefillVersion.current) setPrefilling(null);
    }
  };

  const changeSource = (type:string) => {
    if(type===sourceTab || !canDiscard()) return;
    prefillVersion.current++;setPrefilling(null);
    const next={...emptyForm(masters.consignor),sourceType:type}; const list=[blankItem()];
    baseline.current=serialise(next,list);savedId.current=null;
    setSourceTab(type);setSourceSearch('');setSources([]);setForm(next);setItems(list);setErrors([]);setWarnings([]);setSourceSummary(null);setNotice('');
  };
  const initialLoaded=useRef(false);
  useEffect(()=>{if(initialInvoiceId && !editing && !initialLoaded.current){initialLoaded.current=true;void pickSource({id:initialInvoiceId},'SALE_INVOICE',true);}},[initialInvoiceId,editing]);

  // ── Derived ─────────────────────────────────────────────────────────────
  const allowedSubTypes = masters.supplyDocMatrix[form.supplyType] || {};
  const allowedDocs = allowedSubTypes[form.subSupplyType] || [];
  const actFrom = Number(form.actFromStateCode || form.fromStateCode);
  const actTo = Number(form.actToStateCode || form.toStateCode);
  const interState = form.sourceType === "SALE_INVOICE" && form.gstInterState !== undefined ? form.gstInterState : !!actFrom && !!actTo && actFrom !== actTo;

  const totals = useMemo(() => {
    let taxable = 0, cgst = 0, sgst = 0, igst = 0, cess = 0;
    items.forEach((i) => {
      const t = Number(i.taxableAmount) || 0;
      taxable += t;
      if (interState) igst += (t * i.gstRate) / 100;
      else { cgst += (t * i.gstRate) / 200; sgst += (t * i.gstRate) / 200; }
      cess += (t * i.cessRate) / 100;
    });
    const other = Number(form.otherValue) || 0;
    const total = taxable + cgst + sgst + igst + cess + other;
    return { taxable: round2(taxable), cgst: round2(cgst), sgst: round2(sgst), igst: round2(igst), cess: round2(cess), other, total: round2(total) };
  }, [items, interState, form.otherValue]);

  const validityPreview = previewValidUntil(Number(form.transDistance), form.vehicleType);

  // Keep sub-type / doc-type combination valid when the parent changes.
  const changeSupplyType = (supplyType: string) => {
    const subs = Object.keys(masters.supplyDocMatrix[supplyType] || {});
    const sub = subs.includes(form.subSupplyType) ? form.subSupplyType : subs[0];
    const docs = masters.supplyDocMatrix[supplyType]?.[sub] || [];
    set({ supplyType, subSupplyType: sub, docType: docs.includes(form.docType) ? form.docType : docs[0] });
  };
  const changeSubType = (sub: string) => {
    const docs = allowedSubTypes[sub] || [];
    set({ subSupplyType: sub, docType: docs.includes(form.docType) ? form.docType : docs[0] });
  };

  // A registered GSTIN fixes the state; auto-select it.
  const changeGstin = (prefix: "from" | "to", raw: string) => {
    const v = raw.toUpperCase().replace(/\s/g, "");
    const patch: any = { [`${prefix}Gstin`]: v };
    const code = /^\d{2}/.test(v) ? Number(v.slice(0, 2)) : null;
    if (code && GST_STATES.some((s) => s.code === code)) {
      patch[`${prefix}StateCode`] = String(code);
      const actKey = prefix === "from" ? "actFromStateCode" : "actToStateCode";
      if (!(form as any)[actKey]) patch[actKey] = String(code);
    }
    set(patch);
  };

  const updateItem = (key: string, patch: Partial<FormItem>) =>
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  // ── Submit ──────────────────────────────────────────────────────────────
  const buildPayload = () => ({
    ...form,
    sourceId: form.sourceType === "MANUAL" ? null : form.sourceId,
    transactionType: Number(form.transactionType),
    fromStateCode: Number(form.fromStateCode) || null,
    actFromStateCode: Number(form.sourceType === "SALE_INVOICE" ? form.actFromStateCode : form.actFromStateCode || form.fromStateCode) || null,
    toStateCode: Number(form.toStateCode) || null,
    actToStateCode: Number(form.sourceType === "SALE_INVOICE" ? form.actToStateCode : form.actToStateCode || form.toStateCode) || null,
    transMode: form.transMode || null,
    transDistance: Number(form.transDistance) || 0,
    transDocDate: form.transDocDate || null,
    items: items.map((i) => ({
      productName: i.productName, productDesc: i.productDesc, hsnCode: i.hsnCode.trim(),
      quantity: Number(i.quantity), qtyUnit: i.qtyUnit, taxableAmount: Number(i.taxableAmount),
      cgstRate: interState ? 0 : i.gstRate / 2, sgstRate: interState ? 0 : i.gstRate / 2,
      igstRate: interState ? i.gstRate : 0, cessRate: Number(i.cessRate) || 0,
    })),
  });

  const save = async (validateOnly=false) => {
    setSaving(true);
    setErrors([]);
    try {
      const payload = buildPayload();
      const res = savedId.current ? await ewayBillApi.update(savedId.current,payload) : await ewayBillApi.create(payload);
      savedId.current=res.data.id;baseline.current=serialise(form,items);
      if(validateOnly) {
        const check=await ewayBillApi.validate(res.data.id);
        setErrors(check.data.errors || []);setWarnings(check.data.warnings || []);setNotice(check.data.message || '');
        if(check.data.valid && check.data.generationAvailable) {const generated=await ewayBillApi.submit(res.data.id);onSaved(generated.data);}
        return;
      }
      showToast(editing ? "E-Way Bill updated" : `Draft ${res.data.refNumber} saved`, "success");
      onSaved(res.data);
    } catch (e: any) {
      const msg = apiError(e, "Failed to save E-Way Bill");
      if (e?.response?.status === 422) {
        setErrors(String(msg).split("\n"));
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else showToast(msg, "error");
    } finally {
      setSaving(false);
    }
  };

  const hasSourceLoaded = form.sourceType !== "MANUAL" && !!form.sourceId;

  return (
    <div className={S.formPage}>
      <div className="border-b border-slate-200 bg-white px-4 py-4 dark:border-white/5 dark:bg-card sm:px-6">
        <div className="mx-auto flex max-w-[1480px] flex-col gap-4">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <button onClick={cancelDraft} className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-blue-600 dark:text-slate-400">
                <Home className="h-3.5 w-3.5" /><ChevronRight className="h-3 w-3" /> Logistics <ChevronRight className="h-3 w-3" /> E-Way Bill <ChevronRight className="h-3 w-3" /> <span className="text-slate-700 dark:text-slate-200">Generate New</span>
              </button>
              <h1 className="text-2xl font-extrabold tracking-tight text-[#142b4b] dark:text-white sm:text-3xl">{editing ? `Edit ${editing.refNumber}` : "Generate E-Way Bill"}</h1>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Enter document, party, item and transport details</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={() => save()} disabled={saving} className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-5 text-sm font-semibold text-[#142b4b] shadow-sm hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-card dark:text-white">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {editing ? "Save Changes" : "Save Draft"}
              </button>
              <button type="button" disabled={saving} onClick={() => save(true)} title={masters.generationAvailable ? "Save, check and generate the official E-Way Bill" : masters.generationMessage || "Check the draft; generation needs the E-Way Bill API setup"} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#075dcc] px-5 text-sm font-bold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-70">
                <FileCheck2 className="h-4 w-4" /> Generate E-Way Bill
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-y-3 md:grid-cols-4">
            {["Document Details", "Parties & Items", "Transportation", "Review"].map((label, index) => (
              <button type="button" key={label} onClick={()=>{setActiveStep(index);document.getElementById(["ewb-document","ewb-parties","ewb-transport","ewb-review"][index])?.scrollIntoView({behavior:"smooth",block:"start"});}} className="flex items-center text-left">
                <span className={clsx("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold", index === activeStep ? "bg-[#0787d9] text-white" : "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300")}>{index + 1}</span>
                <span className={clsx("ml-2 text-xs sm:ml-3 sm:text-sm font-semibold", index === activeStep ? "text-[#075dcc]" : "text-slate-600 dark:text-slate-300")}>{label}</span>
                {index < 3 && <span className="mx-4 hidden h-px flex-1 bg-slate-300 sm:block dark:bg-white/10" />}
              </button>
            ))}
          </div>
          {hasSourceLoaded && <span className="w-fit rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-300">From {SOURCE_LABELS[form.sourceType]} · {form.docNo}</span>}
        </div>
      </div>
      <div id="ewb-form-body" className={S.formBody}>
        <div className="mx-auto w-full min-w-0 max-w-[1480px] space-y-3 p-3 sm:p-4 md:p-6">
          {errors.length > 0 && (
            <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 rounded-xl px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-400 mb-1">
                <AlertTriangle className="h-4 w-4" /> Fix these before saving
              </div>
              <ul className="list-disc pl-6 text-xs text-red-600 dark:text-red-300 space-y-0.5">
                {errors.map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            </div>
          )}

          {notice && <p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">{notice}</p>}
          {warnings.length > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"><ul className="list-disc pl-4 space-y-1">{warnings.map((warning,index)=><li key={index}>{warning}</li>)}</ul></div>}
          {sourceSummary && <div className={S.formCard}><p className="font-semibold text-sm">Invoice {form.docNo} · {formatCurrency(sourceSummary.invoiceAmount)}</p><div className="mt-2 grid gap-2 sm:grid-cols-2 text-xs"><p>Billing: {sourceSummary.billingAddress || 'Not available'}</p><p>Shipping: {sourceSummary.shippingAddress || 'Not available'}</p><p>Recipient contact: {sourceSummary.phone || 'Not available'} {sourceSummary.email}</p><p>Supplier contact: {sourceSummary.supplierPhone || 'Not available'} {sourceSummary.supplierEmail}</p></div>{sourceSummary.movementSources?.map((doc:any)=><button type="button" key={doc.id} className="mt-2 mr-3 text-xs text-orange-600 underline" onClick={()=>pickSource(doc,'DELIVERY_CHALLAN')}>Use {doc.docNo} ({doc.status})</button>)}</div>}

          {/* ── Source picker ─────────────────────────────────────────── */}
          {!editing && (
            <div className={S.formCard}>
              <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                <span className="text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide">Create from</span>
                <div className={S.segWrap}>
                  {["SALE_INVOICE", "DELIVERY_CHALLAN", "MANUAL"].map((t) => (
                    <button
                      key={t}
                      onClick={() => changeSource(t)}
                      className={clsx(
                        S.seg,
                        sourceTab === t ? S.segOn : S.segOff
                      )}
                    >
                      {SOURCE_LABELS[t]}
                    </button>
                  ))}
                </div>
              </div>

              {sourceTab === "MANUAL" ? (
                <p className="text-xs text-gray-500 dark:text-slate-400">Enter all details below. Use this for purchases, job work, or any movement not recorded as a document in the ERP.</p>
              ) : (
                <>
                  <div className="relative mb-2">
                    <Search className="h-4 w-4 text-gray-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      className={clsx(S.input, "pl-9")}
                      placeholder={`Search ${SOURCE_LABELS[sourceTab].toLowerCase()} number or party…`}
                      value={sourceSearch}
                      onChange={(e) => setSourceSearch(e.target.value)}
                    />
                  </div>
                  <div className="border border-gray-200 dark:border-white/10 rounded-xl max-h-56 overflow-y-auto custom-scrollbar">
                    {loadingSources ? (
                      <div className="py-8 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-gray-400 dark:text-slate-500" /></div>
                    ) : sources.length === 0 ? (
                      <p className="py-8 text-center text-xs text-gray-400 dark:text-slate-500">No {SOURCE_LABELS[sourceTab].toLowerCase()}s found</p>
                    ) : (
                      sources.map((d) => {
                        const selected = form.sourceId === d.id && form.sourceType === sourceTab;
                        const below = d.amount < masters.threshold;
                        return (
                          <button
                            key={d.id}
                            disabled={prefilling === d.id}
                            onClick={() => d.existingEwb ? (canDiscard() && onExisting?.(d.existingEwb.id)) : pickSource(d)}
                            className={clsx(
                              "w-full flex items-center justify-between gap-3 px-3 py-2.5 border-b border-gray-50 dark:border-white/5 last:border-0 text-left transition-colors",
                              selected ? "bg-orange-50 dark:bg-orange-500/10" : "hover:bg-gray-50 dark:hover:bg-white/5",
                              d.existingEwb && "bg-slate-50"
                            )}
                          >
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-semibold font-mono text-orange-600 dark:text-orange-400 flex items-center gap-2">
                                {d.docNo}
                                {selected && <CheckCircle2 className="h-3.5 w-3.5 text-[#f58220]" />}
                              </div>
                              <div className="text-[11px] text-gray-500 dark:text-slate-400 break-words">{d.partyName} {d.partyType ? `(${d.partyType})` : ""} · {formatDate(d.date)}</div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs sm:text-sm font-bold font-mono text-gray-900 dark:text-white">{formatCurrency(d.amount)}</div>
                              {d.existingEwb ? (
                                <div className="text-[11px] text-emerald-600 dark:text-emerald-400">{d.existingEwb.status} · {d.existingEwb.ewbNumber || d.existingEwb.refNumber} · Open</div>
                              ) : below ? (
                                <div className="text-[11px] text-gray-400 dark:text-slate-500">Below ₹{masters.threshold.toLocaleString("en-IN")} · optional</div>
                              ) : <div className="text-[11px] text-slate-500">No E-Way Bill</div>}
                              {prefilling === d.id && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#f58220] ml-auto" />}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ── Transaction details ───────────────────────────────────── */}
          <Section icon={FileCheck2} title="Document & Transaction Details">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6">
              <Field label="Supply Type" required>
                <select className={S.select} value={form.supplyType} onChange={(e) => changeSupplyType(e.target.value)}><option value="O">Outward</option><option value="I">Inward</option></select>
              </Field>
              <Field label="Sub-supply Type" required>
                <select className={S.select} value={form.subSupplyType} onChange={(e) => changeSubType(e.target.value)}>{Object.keys(allowedSubTypes).map((k) => <option key={k} value={k}>{masters.subSupplyTypes[k]}</option>)}</select>
              </Field>
              <Field label="Document Type" required>
                <select className={S.select} value={form.docType} onChange={(e) => set({ docType: e.target.value })}>{allowedDocs.map((k) => <option key={k} value={k}>{masters.docTypes[k]}</option>)}</select>
              </Field>
              <Field label="Document No." required><input className={S.input} maxLength={16} value={form.docNo} onChange={(e) => set({ docNo: e.target.value })} placeholder="INV-2026-00124" /></Field>
              <Field label="Document Date" required><input type="date" className={S.input} value={form.docDate} max={dateInput(new Date())} onChange={(e) => set({ docDate: e.target.value })} /></Field>
              <Field label="Transaction Type" required>
                <select className={S.select} value={form.transactionType} onChange={(e) => set({ transactionType: e.target.value })}>{Object.entries(TRANSACTION_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </Field>
              {form.sourceType === "SALE_INVOICE" && <Field label="GST as charged on invoice" required><select className={S.select} value={form.gstInterState ? "igst" : "local"} onChange={e=>set({gstInterState:e.target.value === "igst"})}><option value="local">CGST + SGST</option><option value="igst">IGST</option></select></Field>}
              <Field label="Reason for Movement (if applicable)" className="sm:col-span-2 xl:col-span-6">
                <input className={S.input} maxLength={20} value={form.subSupplyDesc} onChange={(e) => set({ subSupplyDesc: e.target.value })} placeholder="e.g. Sale, Job Work, Stock Transfer, Exhibition, Others" />
              </Field>
            </div>
          </Section>
          {/* ── Parties ───────────────────────────────────────────────── */}
          <div id="ewb-parties" className="grid md:grid-cols-2 gap-4 scroll-mt-6">
            <PartyCard title="Supplier / Dispatch From (Consignor)" prefix="from" form={form} set={set} changeGstin={changeGstin} />
            <PartyCard title="Recipient / Ship To (Consignee)" prefix="to" form={form} set={set} changeGstin={changeGstin} />
          </div>

          {/* ── Items ─────────────────────────────────────────────────── */}
          <Section
            icon={Package}
            title="Goods / Item Details"
            right={<button onClick={() => setItems((l) => [...l, blankItem()])} className="inline-flex items-center gap-1.5 rounded-md border border-blue-500 px-3 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/10"><Plus className="h-3.5 w-3.5" /> Add Item</button>}
            flush
          >
            <div className="overflow-x-auto">
              <table className={clsx(S.itemsTable, "min-w-[900px]")}>
                <thead>
                  <tr className={S.itemsThRow}>
                    <th className={clsx(S.itemsTh, "w-8 text-center")}>#</th>
                    <th className={clsx(S.itemsTh, "text-left")}>Product Name</th>
                    <th className={clsx(S.itemsTh, "text-left w-28")}>HSN</th>
                    <th className={clsx(S.itemsTh, "text-right w-24")}>Qty</th>
                    <th className={clsx(S.itemsTh, "w-24")}>Unit</th>
                    <th className={clsx(S.itemsTh, "text-right w-32")}>Taxable Value</th>
                    <th className={clsx(S.itemsTh, "w-24")}>GST %</th>
                    <th className={clsx(S.itemsTh, "text-right w-20")}>Cess %</th>
                    <th className={clsx(S.itemsTh, "text-right w-28")}>Tax</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((i, idx) => {
                    const tax = round2((i.taxableAmount * (i.gstRate + i.cessRate)) / 100);
                    return (
                      <tr key={i.key} className={S.itemsRow}>
                        <td className={clsx(S.itemsTd, "text-center text-xs text-gray-400 dark:text-slate-500")}>{idx + 1}</td>
                        <td className={S.itemsTd}>
                          <input className={S.itemsInput} value={i.productName} placeholder="Product name" onChange={(e) => updateItem(i.key, { productName: e.target.value })} />
                        </td>
                        <td className={S.itemsTd}>
                          <input
                            className={clsx(S.itemsInput, i.hsnCode && !/^\d{4,8}$/.test(i.hsnCode) && "text-red-600")}
                            value={i.hsnCode} placeholder="e.g. 1904" inputMode="numeric" maxLength={8}
                            onChange={(e) => updateItem(i.key, { hsnCode: e.target.value.replace(/\D/g, "") })}
                          />
                        </td>
                        <td className={S.itemsTd}>
                          <input type="number" min={0} className={clsx(S.itemsInput, "text-right")} value={i.quantity} onChange={(e) => updateItem(i.key, { quantity: Number(e.target.value) })} />
                        </td>
                        <td className={S.itemsTd}>
                          <select className={clsx(S.itemsInput, "cursor-pointer")} value={i.qtyUnit} onChange={(e) => updateItem(i.key, { qtyUnit: e.target.value })}>
                            {(UQC_OPTIONS.includes(i.qtyUnit) ? UQC_OPTIONS : [i.qtyUnit, ...UQC_OPTIONS]).map((u) => <option key={u} value={u}>{u || "Select unit"}</option>)}
                          </select>
                        </td>
                        <td className={S.itemsTd}>
                          <input type="number" min={0} step="0.01" className={clsx(S.itemsInput, "text-right")} value={i.taxableAmount} onChange={(e) => updateItem(i.key, { taxableAmount: Number(e.target.value) })} />
                        </td>
                        <td className={S.itemsTd}>
                          <select className={clsx(S.itemsInput, "cursor-pointer")} value={i.gstRate} onChange={(e) => updateItem(i.key, { gstRate: Number(e.target.value) })}>
                            {Array.from(new Set([0, 0.25, 3, 5, 12, 18, 28, i.gstRate])).sort((a, b) => a - b).map((r) => <option key={r} value={r}>{r}%</option>)}
                          </select>
                        </td>
                        <td className={S.itemsTd}>
                          <input type="number" min={0} className={clsx(S.itemsInput, "text-right")} value={i.cessRate} onChange={(e) => updateItem(i.key, { cessRate: Number(e.target.value) })} />
                        </td>
                        <td className={clsx(S.itemsTd, "text-right text-xs font-mono text-gray-600 dark:text-slate-300 px-3")}>{formatCurrency(tax)}</td>
                        <td className="text-center">
                          <button
                            onClick={() => setItems((l) => (l.length > 1 ? l.filter((x) => x.key !== i.key) : l))}
                            className="p-1.5 text-gray-300 dark:text-slate-600 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                            aria-label="Remove item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-4 p-4 border-t border-gray-100 dark:border-white/5">
              <div className="w-full lg:w-80 space-y-2.5 p-4 bg-gray-50/50 dark:bg-white/[0.02] rounded-xl border border-gray-100 dark:border-white/5 text-xs sm:text-sm">
                <TotalRow label="Taxable Value" value={totals.taxable} />
                {interState ? (
                  <TotalRow label="IGST" value={totals.igst} />
                ) : (
                  <>
                    <TotalRow label="CGST" value={totals.cgst} />
                    <TotalRow label="SGST" value={totals.sgst} />
                  </>
                )}
                {totals.cess > 0 && <TotalRow label="Cess" value={totals.cess} />}
                <div className="flex items-center justify-between">
                  <span className="text-gray-500 dark:text-slate-400">Other Charges</span>
                  <input
                    type="number" step="0.01" className="w-24 text-right font-mono font-semibold text-xs border border-gray-200 dark:border-white/10 rounded-lg px-2 py-1 bg-white dark:bg-[#13151f] text-gray-800 dark:text-white outline-none focus:border-orange-400"
                    value={form.otherValue} onChange={(e) => set({ otherValue: Number(e.target.value) as any })}
                  />
                </div>
                <div className="pt-2 border-t border-gray-200 dark:border-white/10 flex items-center justify-between">
                  <span className="font-bold text-gray-900 dark:text-white text-sm sm:text-base">Total Invoice Value</span>
                  <span className="text-lg sm:text-xl font-bold font-mono text-[#f58220]">{formatCurrency(totals.total)}</span>
                </div>
                {totals.total > 0 && totals.total < masters.threshold && (
                  <p className="text-[11px] text-gray-500 dark:text-slate-400 flex items-start gap-1 pt-1">
                    <Info className="h-3 w-3 mt-0.5 shrink-0" />
                    Below ₹{masters.threshold.toLocaleString("en-IN")} — E-Way Bill is optional for intra-state movement in most states.
                  </p>
                )}
              </div>
            </div>
          </Section>

          {/* ── Part B ────────────────────────────────────────────────── */}
          <Section icon={Truck} title="Transportation Details (Part B)">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Field label="Mode of Transport">
                <select className={S.select} value={form.transMode} onChange={(e) => set({ transMode: e.target.value })}>
                  <option value="">Not yet known (Part A only)</option>
                  {Object.entries(masters.transModes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <Field label="Approx. Distance (km)" required>
                <input type="number" min={1} max={4000} className={S.input} value={form.transDistance || ""} onChange={(e) => set({ transDistance: Number(e.target.value) as any })} />
              </Field>
              <Field label="Transporter ID (GSTIN/TRANSIN)">
                <input className={S.input} maxLength={15} value={form.transporterId} onChange={(e) => set({ transporterId: e.target.value.toUpperCase() })} />
              </Field>
              <Field label="Transporter Name">
                <input className={S.input} value={form.transporterName} onChange={(e) => set({ transporterName: e.target.value })} />
              </Field>
              {form.transMode === "1" && (
                <>
                  <Field label="Vehicle Type">
                    <select className={S.select} value={form.vehicleType} onChange={(e) => set({ vehicleType: e.target.value })}>
                      <option value="R">Regular</option>
                      <option value="O">Over Dimensional Cargo</option>
                    </select>
                  </Field>
                  <Field label="Vehicle No." required>
                    <input className={S.input} value={form.vehicleNo} placeholder="TN01AB1234" onChange={(e) => set({ vehicleNo: e.target.value.toUpperCase() })} />
                  </Field>
                </>
              )}
              {form.transMode && form.transMode !== "1" && (
                <>
                  <Field label="Transport Doc No." required>
                    <input className={S.input} value={form.transDocNo} onChange={(e) => set({ transDocNo: e.target.value })} />
                  </Field>
                  <Field label="Transport Doc Date" required>
                    <input type="date" className={S.input} value={form.transDocDate} onChange={(e) => set({ transDocDate: e.target.value })} />
                  </Field>
                </>
              )}
            </div>
            <div className="mt-3 flex items-center gap-2 text-xs text-gray-500 dark:text-slate-400 bg-orange-50/50 dark:bg-orange-500/5 border border-orange-100 dark:border-orange-500/10 rounded-xl px-3 py-2">
              <Info className="h-3.5 w-3.5" />
              {validityPreview && (form.vehicleNo || form.transDocNo)
                ? <>If generated now, valid until <span className="font-semibold text-[#f58220]">{formatDateTime(validityPreview)}</span> (1 day per {form.vehicleType === "O" ? 20 : 200} km).</>
                : "Validity starts once vehicle / transport document details are entered."}
            </div>
          </Section>

          <div id="ewb-review" className="scroll-mt-6"><Section title="Review"><p className="text-sm">{form.docType} {form.docNo} · {formatCurrency(totals.total)} · {items.length} items</p><p className="text-xs mt-2">{form.fromTradeName} → {form.toTradeName} · {form.vehicleNo || form.transDocNo || "Transport details incomplete"}</p><p className="text-xs mt-2">Saving or validating this document does not dispatch inventory.</p></Section></div>
          <Section title="Notes (internal)">
            <textarea className={clsx(S.input, "min-h-[64px]")} value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Not sent to the portal" />
          </Section>
        </div>
      </div>

      <div className="sticky bottom-0 z-20 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(15,23,42,0.06)] backdrop-blur dark:border-white/5 dark:bg-card/95 sm:px-6">
        <div className="mx-auto flex max-w-[1480px] flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <p className="flex flex-1 items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-300"><Info className="h-4 w-4 shrink-0" /> E-Way Bill number is issued only after successful validation on the authorised GST E-Way Bill system.</p>
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button onClick={cancelDraft} className="h-10 rounded-md border border-slate-300 bg-white px-5 text-sm font-semibold text-[#142b4b] hover:bg-slate-50 dark:border-white/10 dark:bg-card dark:text-white">Cancel</button>
            <button onClick={() => save()} disabled={saving} className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-5 text-sm font-semibold text-[#142b4b] hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-card dark:text-white">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {editing ? "Save Changes" : "Save Draft"}</button>
            <button type="button" disabled={saving} onClick={() => save(true)} title={masters.generationAvailable ? "Save, check and generate the official E-Way Bill" : masters.generationMessage || "Check the draft; generation needs the E-Way Bill API setup"} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#075dcc] px-5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-70"><FileCheck2 className="h-4 w-4" /> Validate & Generate</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Small building blocks ─────────────────────────────────────────────────
function Section({ icon: Icon, title, right, children, flush }: { icon?: any; title: string; right?: React.ReactNode; children: React.ReactNode; flush?: boolean }) {
  const recipient = title.startsWith("Recipient");
  const supplier = title.startsWith("Supplier");
  return (
    <div id={title.startsWith("Document") ? "ewb-document" : title.startsWith("Transportation") ? "ewb-transport" : undefined} className={clsx(S.card, "overflow-hidden scroll-mt-6")}>
      <div className={clsx(S.cardHead, supplier && "bg-blue-50/80 dark:bg-blue-500/10", recipient && "bg-emerald-50/80 dark:bg-emerald-500/10")}>
        <span className={clsx(S.cardHeadTitle, supplier && "text-blue-700 dark:text-blue-300", recipient && "text-emerald-700 dark:text-emerald-300")}>
          {Icon && <Icon className={clsx("h-3.5 w-3.5", recipient ? "text-emerald-600" : "text-blue-600")} />} {title}
        </span>
        {right}
      </div>
      <div className={flush ? "" : "p-4 sm:p-5"}>{children}</div>
    </div>
  );
}

function Field({ label, required, children, className }: { label: string; required?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <label className={clsx("block", className)}>
      <span className={S.label}>{label}{required && <span className="text-red-500"> *</span>}</span>
      {children}
    </label>
  );
}

function TotalRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-gray-500 dark:text-slate-400">{label}</span>
      <span className="font-mono font-semibold text-gray-800 dark:text-white">{formatCurrency(value)}</span>
    </div>
  );
}

function PartyCard({ title, prefix, form, set, changeGstin }: {
  title: string; prefix: "from" | "to"; form: any; set: (p: any) => void; changeGstin: (p: "from" | "to", v: string) => void;
}) {
  const k = (f: string) => `${prefix}${f}`;
  const actKey = prefix === "from" ? "actFromStateCode" : "actToStateCode";
  const gstin = form[k("Gstin")];
  const registered = gstin && gstin !== "URP";
  const gstinBad = registered && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin);
  return (
    <Section icon={Building2} title={title}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="GSTIN (URP if unregistered)" required>
          <input className={clsx(S.input, gstinBad && "!border-red-400")} maxLength={15} value={gstin} onChange={(e) => changeGstin(prefix, e.target.value)} />
        </Field>
        <Field label="Name" required>
          <input className={S.input} value={form[k("TradeName")]} onChange={(e) => set({ [k("TradeName")]: e.target.value })} />
        </Field>
        <Field label="Address Line 1" className="col-span-2">
          <input className={S.input} maxLength={120} value={form[k("Addr1")]} onChange={(e) => set({ [k("Addr1")]: e.target.value })} />
        </Field>
        <Field label="Address Line 2" className="col-span-2">
          <input className={S.input} maxLength={120} value={form[k("Addr2")]} onChange={(e) => set({ [k("Addr2")]: e.target.value })} />
        </Field>
        <Field label="Place">
          <input className={S.input} maxLength={50} value={form[k("Place")]} onChange={(e) => set({ [k("Place")]: e.target.value })} />
        </Field>
        <Field label="Pincode" required>
          <input className={S.input} maxLength={6} inputMode="numeric" value={form[k("Pincode")]} onChange={(e) => set({ [k("Pincode")]: e.target.value.replace(/\D/g, "") })} />
        </Field>
        <Field label={prefix === "from" ? "State (as per GSTIN)" : "State (Bill To)"} required>
          <select className={S.select} value={form[k("StateCode")]} disabled={registered && !gstinBad} onChange={(e) => set({ [k("StateCode")]: e.target.value })}>
            <option value="">Select state</option>
            {GST_STATES.map((s) => <option key={s.code} value={s.code}>{String(s.code).padStart(2, "0")} - {s.name}</option>)}
          </select>
        </Field>
        <Field label={prefix === "from" ? "Actual Dispatch State" : "Actual Ship-To State"} required>
          <select className={S.select} value={form[actKey]} onChange={(e) => set({ [actKey]: e.target.value })}>
            <option value="">Same as above</option>
            {GST_STATES.map((s) => <option key={s.code} value={s.code}>{String(s.code).padStart(2, "0")} - {s.name}</option>)}
          </select>
        </Field>
      </div>
    </Section>
  );
}
