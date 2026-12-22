"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Receipt, Plus, Search, RefreshCw, X,
  Printer, ChevronDown, Trash2, Share2, Calendar,
  AlignLeft, FileText, ArrowLeft, Download,
  Tag, Truck, Eye, Paperclip,
} from "lucide-react";
import { clsx } from "clsx";
import { vendorsApi, vendorInvoicesApi, grnApi, purchaseOrdersApi, accountsApi, settingsApi } from "@/lib/api";
import { toast } from "react-hot-toast";
import { formatDate, shareText } from "@/lib/utils";
import { Modal } from "@/components/ui/Modal";
import AccountFormModal from "@/components/modals/AccountFormModal";
import GSTInvoice from "@/components/documents/GSTInvoice";
import SearchAutocomplete from "@/components/ui/SearchAutocomplete";
import { dedupeById, matchesSearch } from "@/lib/search";
import { hsnError } from "@/lib/hsn-gst";
import { GstLines, isInterState, knownState, placeOfSupplyOf, useSellerState } from "@/lib/place-of-supply";
import { STATE_OPTIONS } from "@/lib/party-form";
import { AttachmentList, useAttachments } from "@/components/common/Attachments";
import { BillItemName, BillOrderFields, EMPTY_ORDER_DETAILS, orderDetailsOf, usePurchaseItems, type BillOrderDetails } from "@/components/modules/purchases/BillOrderFields";

const FALLBACK_COMPANY = {
  name: "My Restaurant",
  gstin: "",
  address: "",
  phone: "",
  email: "",
  state: "Tamil Nadu"
};

// ── Constants ────────────────────────────────────────────────────────────────

const UNITS = [
  { label: "None",             short: "None", code: "NONE" },
  { label: "Bags (Bag)",       short: "Bag",  code: "BAG" },
  { label: "Box (Box)",        short: "Box",  code: "BOX" },
  { label: "Grams (Grm)",      short: "Grm",  code: "GRM" },
  { label: "Kilograms (Kgs)",  short: "Kgs",  code: "KGS" },
  { label: "Liters (Ltr)",     short: "Ltr",  code: "LTR" },
  { label: "Meters (Mtr)",     short: "Mtr",  code: "MTR" },
  { label: "Numbers (Nos)",    short: "Nos",  code: "NOS" },
  { label: "Packs (Pkt)",      short: "Pkt",  code: "PKT" },
  { label: "Pieces (Pcs)",     short: "Pcs",  code: "PCS" },
];

const TAX_OPTIONS = [
  { label: "NONE", value: 0 },
  { label: "GST@0%", value: 0 },
  { label: "GST@5%", value: 5 },
  { label: "GST@12%", value: 12 },
  { label: "GST@18%", value: 18 },
  { label: "GST@28%", value: 28 },
  { label: "IGST@5%", value: 5 },
  { label: "IGST@12%", value: 12 },
  { label: "IGST@18%", value: 18 },
  { label: "IGST@28%", value: 28 },
];

const STATUS_STYLES: Record<string, { label: string; color: string; bg: string; border: string }> = {
  PENDING:  { label: "Pending",  color: "text-amber-600 dark:text-amber-400",   bg: "bg-amber-50 dark:bg-amber-950/30",   border: "border-amber-200 dark:border-amber-900/40" },
  MATCHED:  { label: "Matched",  color: "text-blue-600 dark:text-blue-400",    bg: "bg-blue-50 dark:bg-blue-950/30",    border: "border-blue-200 dark:border-blue-900/40" },
  APPROVED: { label: "Approved", color: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-950/30", border: "border-emerald-200 dark:border-emerald-900/40" },
  MISMATCH: { label: "Mismatch", color: "text-rose-600 dark:text-rose-400",    bg: "bg-rose-50 dark:bg-rose-950/30",    border: "border-rose-200 dark:border-rose-900/40" },
  PAID:     { label: "Paid",     color: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-950/30", border: "border-emerald-200 dark:border-emerald-900/40" },
};

// ── Helper Functions for Product Units ───────────────────────────────────────

function normalizeUnit(raw: string | undefined | null): string {
  if (!raw) return "NONE";
  const s = raw.trim().toUpperCase();
  if (!s || s === "NONE") return "NONE";

  if (s === "KG" || s === "KGS" || s === "KILOGRAM" || s === "KILOGRAMS") return "KGS";
  if (s === "G" || s === "GRM" || s === "GRAM" || s === "GRAMS" || s === "GM") return "GRM";
  if (s === "L" || s === "LTR" || s === "LITER" || s === "LITERS" || s === "LITRE" || s === "LITRES") return "LTR";
  if (s === "PC" || s === "PCS" || s === "PIECE" || s === "PIECES") return "PCS";
  if (s === "NO" || s === "NOS" || s === "NUMBER" || s === "NUMBERS") return "NOS";
  if (s === "BOX" || s === "BOXES") return "BOX";
  if (s === "BAG" || s === "BAGS") return "BAG";
  if (s === "BDL" || s === "BUNDLE" || s === "BUNDLES") return "BDL";
  if (s === "CT" || s === "CARAT" || s === "CARATS") return "CT";
  if (s === "CMS" || s === "CENTIMETER" || s === "CENTIMETERS") return "CMS";
  if (s === "DZN" || s === "DOZEN" || s === "DOZENS") return "DZN";
  if (s === "MTR" || s === "METER" || s === "METERS" || s === "METRE") return "MTR";
  if (s === "PKT" || s === "PACK" || s === "PACKS" || s === "PACKET" || s === "PACKETS") return "PKT";
  if (s === "ROLL" || s === "ROLLS") return "ROLL";
  if (s === "SQF" || s === "SQFT" || s === "SQUARE FEET") return "SQF";
  if (s === "TNE" || s === "TON" || s === "TONS") return "TNE";
  if (s === "UNT" || s === "UNIT" || s === "UNITS") return "UNT";

  const match = UNITS.find(u => u.code === s || u.short.toUpperCase() === s || u.label.toUpperCase().includes(s));
  return match ? match.code : s;
}

function getUnitOptions(item: LineItem): { code: string; short: string; label: string }[] {
  if (!item.productId && !item.unit) return UNITS;
  const configured: { code: string; short: string; label: string }[] = [];
  const seen = new Set<string>();

  const addUnit = (codeOrName: string, labelStr?: string) => {
    if (!codeOrName) return;
    const norm = normalizeUnit(codeOrName);
    const existingUnit = UNITS.find(u => u.code === norm);
    const code = existingUnit ? existingUnit.code : norm;
    const short = existingUnit ? existingUnit.short : codeOrName;
    const label = labelStr || (existingUnit ? existingUnit.label : short);

    if (!seen.has(code)) {
      seen.add(code);
      configured.push({ code, short, label });
    }
  };

  if (item.unit && item.unit !== "NONE") {
    addUnit(item.unit);
  }
  if (item.baseUnit) {
    const baseName = typeof item.baseUnit === "string" ? item.baseUnit : item.baseUnit.shortName || item.baseUnit.name;
    addUnit(baseName);
  }
  (item.conversions || []).forEach((c: any) => {
    const convUnit = c.unit ? (typeof c.unit === "string" ? c.unit : c.unit.shortName || c.unit.name) : c.unitId;
    if (convUnit) addUnit(convUnit);
  });

  return configured.length > 0 ? configured : UNITS;
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface LineItem {
  id: string;
  name: string;
  qty: number;
  unit: string;
  rate: number;
  taxPct: number;
  taxLabel: string;
  hsnCode?: string;
  /** Set when the line was picked from the item list. */
  inventoryItemId?: string;
  productId?: string;
  isBulk?: boolean;
  baseUnit?: any;
  conversions?: any[];
}

function makeItem(): LineItem {
  return { id: Math.random().toString(36).slice(2), name: "", qty: 1, unit: "NONE", rate: 0, taxPct: 0, taxLabel: "NONE" };
}

function computeRow(item: LineItem, mode: "without_tax" | "with_tax" = "without_tax") {
  if (mode === "with_tax") {
    const gross = item.qty * item.rate;
    const base = item.taxPct > 0 ? parseFloat((gross / (1 + item.taxPct / 100)).toFixed(2)) : gross;
    const taxAmt = parseFloat((gross - base).toFixed(2));
    return { base, taxAmt, amount: parseFloat(gross.toFixed(2)) };
  } else {
    const base = parseFloat((item.qty * item.rate).toFixed(2));
    const taxAmt = parseFloat((base * item.taxPct / 100).toFixed(2));
    return { base, taxAmt, amount: parseFloat((base + taxAmt).toFixed(2)) };
  }
}

/** A line's price before tax, also when it was typed with tax. */
const rateBeforeTax = (item: LineItem, mode: "without_tax" | "with_tax") =>
  mode === "with_tax" && item.qty > 0 ? parseFloat((computeRow(item, mode).base / item.qty).toFixed(4)) : item.rate;

// ── MiniCalendar ──────────────────────────────────────────────────────────────
const MONTH_NAMES = ["January","February","March","April","May","June",
  "July","August","September","October","November","December"];
const DAY_NAMES = ["Su","Mo","Tu","We","Th","Fr","Sa"];

function MiniCalendar({ value, onChange, onClose }: {
  value: string; onChange: (v: string) => void; onClose: () => void;
}) {
  const today = new Date();
  const selected = value ? new Date(value + "T00:00:00") : today;
  const [viewYear, setViewYear] = useState(selected.getFullYear());
  const [viewMonth, setViewMonth] = useState(selected.getMonth());

  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const prevMonth = () => { if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1); } else setViewMonth(m => m - 1); };
  const nextMonth = () => { if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1); } else setViewMonth(m => m + 1); };
  const isSelected = (d: number) => Boolean(value) && selected.getFullYear() === viewYear && selected.getMonth() === viewMonth && selected.getDate() === d;
  const isToday = (d: number) => today.getFullYear() === viewYear && today.getMonth() === viewMonth && today.getDate() === d;

  const currentYear = today.getFullYear();
  const years = Array.from({ length: 30 }, (_, i) => currentYear - 15 + i);

  return (
    <div className="bg-white dark:bg-[#13151f] rounded-xl shadow-2xl border border-gray-200 dark:border-white/10 p-3 w-64 select-none">
      <div className="flex items-center justify-between mb-2 gap-1">
        <button onClick={prevMonth} className="w-6 h-6 flex items-center justify-center rounded hover:bg-gray-100 dark:hover:bg-white/10 text-gray-500 dark:text-slate-400">
          <ChevronDown size={14} className="rotate-90" />
        </button>
        <div className="flex items-center gap-1">
          <select
            value={viewMonth}
            onChange={e => setViewMonth(Number(e.target.value))}
            className="text-xs font-semibold text-gray-800 dark:text-white bg-transparent border-0 outline-none cursor-pointer hover:text-orange-600 dark:hover:text-orange-400"
          >
            {MONTH_NAMES.map((m, idx) => (
              <option key={m} value={idx} className="dark:bg-[#13151f]">{m}</option>
            ))}
          </select>
          <select
            value={viewYear}
            onChange={e => setViewYear(Number(e.target.value))}
            className="text-xs font-semibold text-gray-800 dark:text-white bg-transparent border-0 outline-none cursor-pointer hover:text-orange-600 dark:hover:text-orange-400"
          >
            {years.map(y => (
              <option key={y} value={y} className="dark:bg-[#13151f]">{y}</option>
            ))}
          </select>
        </div>
        <button onClick={nextMonth} className="w-6 h-6 flex items-center justify-center rounded hover:bg-gray-100 dark:hover:bg-white/10 text-gray-500 dark:text-slate-400">
          <ChevronDown size={14} className="-rotate-90" />
        </button>
      </div>
      <div className="grid grid-cols-7 mb-1">
        {DAY_NAMES.map(d => <div key={d} className="text-center text-[10px] font-semibold text-gray-400 dark:text-slate-500 py-0.5">{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {cells.map((d, i) => d === null ? <div key={i} /> : (
          <button key={i}
            onClick={() => { onChange(`${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`); onClose(); }}
            className={clsx("w-full aspect-square flex items-center justify-center text-xs rounded-lg font-medium transition-colors",
              isSelected(d) && "bg-orange-500 text-white",
              !isSelected(d) && isToday(d) && "bg-orange-100 dark:bg-orange-950/40 text-orange-600 dark:text-orange-400",
              !isSelected(d) && !isToday(d) && "text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-white/10"
            )}
          >{d}</button>
        ))}
      </div>
      <div className="mt-2 flex justify-between items-center border-t border-gray-100 dark:border-white/10 pt-2">
        <button onClick={() => { const t = new Date(); onChange(`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,"0")}-${String(t.getDate()).padStart(2,"0")}`); onClose(); }} className="text-[11px] font-semibold text-orange-500 hover:text-orange-700 dark:hover:text-orange-400">Today</button>
        <button onClick={onClose} className="text-[11px] text-gray-400 dark:text-slate-400 hover:text-gray-600 dark:hover:text-white">Close</button>
      </div>
    </div>
  );
}

const notifyFile = (message: string, type: string) =>
  type === "error" ? toast.error(message) : type === "success" ? toast.success(message) : toast(message);

/** The files kept with a saved bill: open them, or attach more. */
function BillFilesModal({ bill, onClose }: { bill: any; onClose: () => void }) {
  const files = useAttachments("VENDOR_BILL", bill.id, notifyFile);
  return (
    <Modal isOpen onClose={onClose} title={`Attachments · ${bill.invoiceNumber}`} size="md">
      {files.inputs}
      {files.items.length === 0 && !files.busy && <p className="text-sm text-gray-500 dark:text-slate-400">No files attached to this bill.</p>}
      <AttachmentList items={files.items} busy={files.busy} onOpen={files.open} onRemove={files.remove} />
      <button type="button" onClick={files.pickDocument} disabled={files.busy}
        className="mt-4 flex items-center gap-2 text-xs font-semibold text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-900/40 rounded-lg px-3 py-2 disabled:opacity-50">
        <Paperclip size={13} /> Attach File
      </button>
    </Modal>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function PurchaseBillsPage() {
  const [view, setView] = useState<"list" | "create">("list");
  const [bills, setBills] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Payment Modal State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentBill, setPaymentBill] = useState<any>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [paymentAccount, setPaymentAccount] = useState("");
  const [paymentMode, setPaymentMode] = useState("CASH");
  const [accounts, setAccounts] = useState<any[]>([]);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [paymentIdempotencyKey, setPaymentIdempotencyKey] = useState("");

  // form
  const [selectedVendor, setSelectedVendor] = useState<any>(null);
  const [vendorSearch, setVendorSearch] = useState("");
  const [vendorPhone, setVendorPhone] = useState("");
  const [billDate, setBillDate] = useState(new Date().toISOString().split("T")[0]);
  const [billNumber, setBillNumber] = useState("Auto");
  const [stateOfSupply, setStateOfSupply] = useState("");
  const [orderDetails, setOrderDetails] = useState<BillOrderDetails>(EMPTY_ORDER_DETAILS);
  const [paymentType, setPaymentType] = useState<"CASH" | "CREDIT">("CASH");
  const [items, setItems] = useState<LineItem[]>([makeItem(), makeItem()]);
  const [priceMode, setPriceMode] = useState<"without_tax" | "with_tax">("without_tax");
  const [showPriceDrop, setShowPriceDrop] = useState(false);
  const [openUnitDrop, setOpenUnitDrop] = useState<string | null>(null);
  const [unitDropRect, setUnitDropRect] = useState<{ top: number; left: number } | null>(null);
  const [showTerms, setShowTerms] = useState(false);
  const [termsText, setTermsText] = useState("");
  const [showDesc, setShowDesc] = useState(false);
  const [description, setDescription] = useState("");
  const [discount, setDiscount] = useState<number>(0);
  const [freight, setFreight] = useState<number>(0);
  const [roundOffEnabled, setRoundOffEnabled] = useState(false);
  const [showShareDrop, setShowShareDrop] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  const [sourcePoId, setSourcePoId] = useState<string | null>(null);
  const [sourceGrnId, setSourceGrnId] = useState<string | null>(null);
  // Files picked here are uploaded right after the bill is saved.
  const files = useAttachments("VENDOR_BILL", null, notifyFile);
  const [filesBill, setFilesBill] = useState<any>(null);

  const calendarRef = useRef<HTMLDivElement>(null);
  const shareDropRef = useRef<HTMLDivElement>(null);
  const priceDropRef = useRef<HTMLDivElement>(null);

  // date filter
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showFromCal, setShowFromCal] = useState(false);
  const [showToCal, setShowToCal] = useState(false);
  const fromCalRef = useRef<HTMLDivElement>(null);
  const toCalRef = useRef<HTMLDivElement>(null);

  // GSTInvoice preview/print modal — holds either a saved bill (from the
  // list) or a synthetic draft object built from the in-progress form.
  const [previewBill, setPreviewBill] = useState<any>(null);
  // Which action GSTInvoice should fire automatically once mounted — without
  // this, "Print"/"Download" from the Share dropdown only opened the
  // preview modal and left the user to find the right button inside it,
  // which looked like the dropdown item did nothing.
  const [previewAutoAction, setPreviewAutoAction] = useState<"print" | "download" | undefined>(undefined);
  const [companyProfile, setCompanyProfile] = useState<any>(null);

  const fmtD = (d: string) => formatDate(d);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [res, accRes, vRes] = await Promise.all([
        vendorInvoicesApi.getAll(),
        accountsApi.getAll().catch(() => ({ data: [] })),
        vendorsApi.getAll()
      ]);
      setBills(res.data?.invoices || res.data || []);
      setAccounts(accRes.data || []);
      setVendors(vRes.data?.vendors || vRes.data || []);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    settingsApi.getCompanyProfile()
      .then(res => setCompanyProfile(res.data))
      .catch(() => {});
  }, []);

  // Deep links from GRN history: ?search=<bill no.> opens the list filtered to
  // that bill; ?status=<bill status> pre-selects the status filter.
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const q = urlParams.get("search");
    const st = urlParams.get("status");
    if (q) setSearch(q);
    if (st) setStatusFilter(st.toUpperCase());
  }, []);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const grnId = urlParams.get('grnId');
    const poId = urlParams.get('poId');

    if (grnId) {
      grnApi.getById(grnId).then(res => {
        const grn = res.data;
        if (grn) {
           setView("create");
           if (grn.procurementOrder?.vendor) {
              const v = grn.procurementOrder.vendor;
              setSelectedVendor(v);
              setVendorSearch(v.name);
              setVendorPhone(v.contact || v.phone || "");
           }
           setSourcePoId(grn.poId);
           setOrderDetails(orderDetailsOf(grn.procurementOrder));
           setSourceGrnId(grn.id);
           // Posting the GRN already made its bill: show that bill's number and date.
           vendorInvoicesApi.getAll({ vendorId: grn.procurementOrder?.vendorId || grn.vendorId }).then(r => {
             const own = (Array.isArray(r.data) ? r.data : []).find((b: any) => b.grnId === grn.id);
             if (!own) return;
             setBillNumber(own.invoiceNumber);
             setStateOfSupply(own.stateOfSupply || "");
             // Its amounts are posted; sending others would be refused.
             setDiscount(Number(own.discountAmount) || 0);
             setFreight(Number(own.freightCost) || 0);
             if (own.billDate) setBillDate(new Date(own.billDate).toLocaleDateString("en-CA"));
           }).catch(() => {});
            let poItems: any[] = [];
            try {
               if (typeof grn.procurementOrder?.items === 'string') {
                  poItems = JSON.parse(grn.procurementOrder.items);
               } else if (Array.isArray(grn.procurementOrder?.items)) {
                  poItems = grn.procurementOrder.items;
               } else if (Array.isArray(grn.procurementOrder?.poItems)) {
                  poItems = grn.procurementOrder.poItems;
               }
            } catch(e) {}

            if (grn.items && grn.items.length > 0) {
               const newItems = grn.items.map((item: any) => {
                  // GST rate = the rate agreed on the PO line (same source the
                  // backend's computeCommercialsFromPO uses). A PO line at 0%
                  // is a real 0% — previously `rate === 0` was treated as
                  // "missing" and fell through to the item master's default
                  // (5%), so a 0% purchase was billed at 5%. Fall back only when
                  // no rate exists at all (`??`, not `||`).
                  const matId = item.materialId || item.inventoryItemId || (item.inventoryItem ? item.inventoryItem.id : null);
                  const poItem = poItems.find((pi: any) => (pi.inventoryItemId === matId || pi.id === matId));
                  const rawRate = poItem?.gstRate ?? item.gstRate ?? 0;
                  const rate = Number(rawRate) || 0;
                  return {
                     id: Math.random().toString(36).slice(2),
                     name: item.inventoryItem?.name || item.itemName || "Material",
                     hsnCode: poItem?.hsnCode || item.inventoryItem?.hsnCode || "",
                     qty: Number(item.acceptedQty ?? item.quantity) || 0,
                     unit: item.inventoryItem?.unit || item.unit || "KGS",
                     rate: Number(item.price) || 0,
                     taxPct: rate,
                     taxLabel: rate > 0 ? `GST@${rate}%` : "NONE"
                  };
               });
               setItems(newItems);
            }

            // Fetch discount and freight from PO or GRN
            let poDiscount = Number(grn.procurementOrder?.discountAmount) || 0;
            let poFreight = Number(grn.procurementOrder?.freightCost) || Number(grn.freightCost) || 0;

            const poSubtotal = Number(grn.procurementOrder?.subtotal) || 0;
            // Priced at the PO's own rate, not the (possibly overridden) actual
            // received price — otherwise a price override alone shifts this
            // ratio and scales the PO's discount up or down with it, even
            // though nothing about how much was actually fulfilled changed.
            const acceptedValueAtPoPrice = (grn.items || []).reduce((acc: number, it: any) => {
              const qty = Number(it.acceptedQty ?? it.quantity ?? 0);
              const matId = it.materialId || it.inventoryItemId;
              const poItem = poItems.find((pi: any) => (pi.inventoryItemId === matId || pi.id === matId));
              const price = Number(poItem?.price ?? it.price ?? 0);
              return acc + (qty * price);
            }, 0);

            if (poSubtotal > 0 && acceptedValueAtPoPrice > 0 && acceptedValueAtPoPrice < poSubtotal) {
              const ratio = acceptedValueAtPoPrice / poSubtotal;
              poDiscount = parseFloat((poDiscount * ratio).toFixed(2));
              poFreight = parseFloat((poFreight * ratio).toFixed(2));
            }

            setDiscount(poDiscount);
            setFreight(poFreight);

            const poTerms = grn.procurementOrder?.vendorNotes || grn.procurementOrder?.deliveryInstructions;
            if (poTerms) {
              setTermsText(poTerms);
              setShowTerms(true);
            }
            const poRemarks = grn.procurementOrder?.internalNotes || grn.procurementOrder?.notes;
            if (poRemarks) {
              setDescription(poRemarks);
              setShowDesc(true);
            } else {
              setDescription(`Auto-generated from GRN: ${grnId} / PO: ${grn.procurementOrder?.poNumber || ''}`);
              setShowDesc(true);
            }
            toast.success("Bill auto-filled from GRN!");
        }
      }).catch(err => {
         console.error("Failed to load GRN for auto-fill", err);
      });
    } else if (poId) {
      purchaseOrdersApi.getById(poId).then(res => {
        const po = res.data;
        if (po) {
          setView("create");
          if (po.vendor) {
            setSelectedVendor(po.vendor);
            setVendorSearch(po.vendor.name);
            setVendorPhone(po.vendor.contact || po.vendor.phone || "");
          }
          setSourcePoId(po.id);
          setOrderDetails(orderDetailsOf(po));
          const poItems = po.poItems || (typeof po.items === 'string' ? JSON.parse(po.items) : po.items) || [];
          if (poItems.length > 0) {
            const newItems = poItems.map((item: any) => {
              const rate = Number(item.gstRate ?? 0) || 0;
              return {
                id: Math.random().toString(36).slice(2),
                name: item.itemName || item.inventoryItem?.name || "Material",
                hsnCode: item.hsnCode || item.inventoryItem?.hsnCode || "",
                qty: Number(item.quantity) || 1,
                unit: item.unit || item.inventoryItem?.unit || "KGS",
                rate: Number(item.price) || 0,
                taxPct: rate,
                taxLabel: rate > 0 ? `GST@${rate}%` : "NONE"
              };
            });
            setItems(newItems);
          }
          const disc = Number(po.discountAmount) || 0;
          const frt = Number(po.freightCost) || 0;
          setDiscount(disc);
          setFreight(frt);

          const poTerms = po.vendorNotes || po.deliveryInstructions;
          if (poTerms) {
            setTermsText(poTerms);
            setShowTerms(true);
          }
          const poRemarks = po.internalNotes || po.notes;
          if (poRemarks) {
            setDescription(poRemarks);
            setShowDesc(true);
          } else {
            setDescription(`Auto-generated from PO: ${po.poNumber || po.id}`);
            setShowDesc(true);
          }
          toast.success("Bill auto-filled from PO!");
        }
      }).catch(err => {
        console.error("Failed to load PO for auto-fill", err);
      });
    }
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (shareDropRef.current && !shareDropRef.current.contains(e.target as Node)) setShowShareDrop(false);
      if (priceDropRef.current && !priceDropRef.current.contains(e.target as Node)) setShowPriceDrop(false);
      if (calendarRef.current && !calendarRef.current.contains(e.target as Node)) setShowCalendar(false);
      if (fromCalRef.current && !fromCalRef.current.contains(e.target as Node)) setShowFromCal(false);
      if (toCalRef.current && !toCalRef.current.contains(e.target as Node)) setShowToCal(false);
      
      if (!(e.target as Element).closest?.('.unit-dropdown-container')) {
        setOpenUnitDrop(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // A bill generated from an approved GRN must mirror it exactly — letting
  // someone edit vendor/items/price here after the fact would desync the
  // bill from the GRN it's supposed to reconcile against.
  const isLockedFromGrn = Boolean(sourceGrnId);
  // Order details, terms and notes of a bill made from an order are the order's own.
  const isFromOrder = Boolean(sourcePoId);
  // Goods bought are supplied to us, so the place of supply is our own state
  // unless another is chosen. It is compared with the vendor's state.
  const ourState = useSellerState(selectedVendor?.franchiseId);
  const placeOfSupply = stateOfSupply || knownState(ourState);
  const vendorState = placeOfSupplyOf(selectedVendor);
  const purchaseItems = usePurchaseItems(orderDetails.purchaseType, orderDetails.isBulk, view === "create" && !isFromOrder);

  // Computed
  const rowData = items.map(item => ({ item, ...computeRow(item, priceMode) }));
  const subtotal = parseFloat(rowData.reduce((s, r) => s + r.base, 0).toFixed(2));
  const rawTotalTax = parseFloat(rowData.reduce((s, r) => s + r.taxAmt, 0).toFixed(2));
  const safeDiscount = Math.min(Math.max(0, Number(discount) || 0), subtotal);
  const safeFreight = Math.max(0, Number(freight) || 0);
  // A discount reduces the taxable value, so GST must be recalculated on the
  // discounted amount — not charged in full and then subtracted afterward,
  // which overstates tax the same way the Purchase Order form used to before
  // it was fixed to apply the discount ratio to GST as well.
  const discountRatio = subtotal > 0 ? Math.max(0, subtotal - safeDiscount) / subtotal : 1;
  const totalTax = safeDiscount > 0 ? parseFloat((rawTotalTax * discountRatio).toFixed(2)) : rawTotalTax;
  const netAmount = Math.max(0, parseFloat((subtotal - safeDiscount + totalTax + safeFreight).toFixed(2)));
  const roundOff = roundOffEnabled ? parseFloat((Math.round(netAmount) - netAmount).toFixed(2)) : 0;
  const finalTotal = parseFloat((netAmount + roundOff).toFixed(2));

  const updateItem = (idx: number, field: keyof LineItem, value: any) =>
    setItems(prev => prev.map((it, i) => i === idx ? { ...it, [field]: value } : it));

  const pickItem = (idx: number, m: any) => {
    const itemId = m.inventoryItemId || (orderDetails.isBulk ? undefined : m.id);
    const gst = Number(m.gstRate) || 0;
    const agreed = selectedVendor?.suppliedMaterials?.find((sm: any) => sm.materialId === itemId)?.price;
    setItems(prev => prev.map((it, i) => i !== idx ? it : {
      ...it,
      name: m.name,
      inventoryItemId: itemId,
      productId: orderDetails.isBulk ? m.productId || m.id : undefined,
      isBulk: orderDetails.isBulk || undefined,
      hsnCode: m.hsnCode || "",
      unit: normalizeUnit(m.unit),
      rate: Number(agreed ?? m.price) || 0,
      taxPct: gst,
      taxLabel: gst > 0 ? `GST@${gst}%` : "NONE",
    }));
  };
  // A name typed over a picked item is no longer that item.
  const typeItemName = (idx: number, name: string) =>
    setItems(prev => prev.map((it, i) => i === idx ? { ...it, name, inventoryItemId: undefined, productId: undefined, isBulk: undefined } : it));

  const addRow = () => setItems(prev => [...prev, makeItem()]);
  const removeRow = (idx: number) => { if (items.length > 1) setItems(prev => prev.filter((_, i) => i !== idx)); };

  const openCreate = () => {
    setSelectedVendor(null); setVendorSearch(""); setVendorPhone("");
    setBillDate(new Date().toISOString().split("T")[0]); setBillNumber("Auto");
    setStateOfSupply(""); setPaymentType("CASH");
    setItems([makeItem(), makeItem()]); setPriceMode("without_tax");
    setOrderDetails(EMPTY_ORDER_DETAILS);
    setDiscount(0); setFreight(0);
    setTermsText(""); setShowTerms(false); setDescription(""); setShowDesc(false);
    files.clearPending();
    setRoundOffEnabled(true); setView("create");
    setSourcePoId(null); setSourceGrnId(null);
  };

  // Builds a synthetic bill object from the in-progress create/edit form
  // state, in the same shape as a saved bill, so both the "Print" and
  // "Download" actions (and a saved-bill row's preview) can share one
  // GSTInvoice preview modal.
  const buildDraftBillPreview = () => ({
    vendor: selectedVendor,
    items: items.filter(i => i.name && i.qty > 0).map(i => ({ ...i, rate: rateBeforeTax(i, priceMode) })),
    interState: isInterState(vendorState, placeOfSupply),
    invoiceNumber: billNumber !== "Auto" ? billNumber : "Draft",
    billDate: billDate || new Date().toISOString(),
    paymentType: paymentType,
    amount: finalTotal,
    discount: safeDiscount,
    discountAmount: safeDiscount,
    freight: safeFreight,
    freightCost: safeFreight,
    subtotal: subtotal,
    totalTax: totalTax
  });

  // A saved VendorInvoice never stores its own line items (only aggregate
  // subtotal/taxAmount/amount) — the "real" line items live on whatever it
  // was actually billed from. Preferring the GRN keeps this consistent with
  // everything else this session: acceptedQty/price there is the actual
  // received transaction, not the PO's ordered commitment. Without either
  // relation (a bill entered with no PO/GRN link) or for the in-progress
  // create-form draft, fall back progressively so the preview never shows
  // an empty item table with a real, nonzero bill silently rendering ₹0.
  const mapBillToInvoiceItems = (bill: any) => {
    if (bill.grn?.items?.length) {
      const poItemByMaterial = new Map<string, any>((bill.procurementOrder?.poItems || []).map((pi: any) => [pi.inventoryItemId, pi] as [string, any]));
      const mapped = bill.grn.items
        .filter((gi: any) => (gi.acceptedQty || 0) > 0)
        .map((gi: any) => ({
          itemName: gi.inventoryItem?.name || "Item",
          quantity: Number(gi.acceptedQty) || 0,
          price: Number(gi.price) || 0,
          gstRate: Number(poItemByMaterial.get(gi.materialId)?.gstRate ?? 0),
          hsnCode: gi.inventoryItem?.hsnCode || undefined,
        }));
      if (mapped.length) return mapped;
    }
    if (bill.procurementOrder?.poItems?.length) {
      return bill.procurementOrder.poItems.map((pi: any) => ({
        itemName: pi.inventoryItem?.name || pi.itemName || "Item",
        quantity: Number(pi.quantity) || 0,
        price: Number(pi.price) || 0,
        gstRate: Number(pi.gstRate) || 0,
        hsnCode: pi.hsnCode || undefined,
      }));
    }
    // A bill typed without an order keeps its lines on the order record behind it.
    const typedLines = bill.items?.length ? bill.items : bill.procurementOrder?.items;
    if (Array.isArray(typedLines) && typedLines.length) {
      return typedLines.map((it: any, idx: number) => ({
        itemName: it.item || it.name || it.itemName || `Item #${idx + 1}`,
        quantity: Number(it.qty ?? it.quantity) || 0,
        price: Number(it.price ?? it.pricePerUnit ?? it.rate) || 0,
        gstRate: Number(it.taxRate ?? it.tax ?? it.taxPct ?? 0),
        hsnCode: it.hsnCode || it.hsn || undefined,
      }));
    }
    // No itemized source at all, but a real recognized amount exists —
    // show one synthetic line rather than silently rendering ₹0.
    if (Number(bill.amount) > 0) {
      const sub = Number(bill.subtotal) || Number(bill.amount);
      const tax = Number(bill.taxAmount) || 0;
      const gstRate = sub > 0 ? Math.round((tax / sub) * 100) : 0;
      return [{
        itemName: bill.invoiceNumber ? `Purchase Bill ${bill.invoiceNumber}` : "Purchase Bill",
        quantity: 1,
        price: sub,
        gstRate,
        hsnCode: undefined,
      }];
    }
    return [];
  };

  const handleDownloadPdf = (bill?: any) => {
    setPreviewAutoAction("download");
    setPreviewBill(bill || buildDraftBillPreview());
  };

  const handleShare = async (bill?: any) => {
    const b = bill || buildDraftBillPreview();
    const summary = [
      `Purchase Bill: ${b.invoiceNumber || "Draft"}`,
      `Vendor: ${b.vendor?.name || selectedVendor?.name || "—"}`,
      `Amount: ₹${Number(b.amount || 0).toLocaleString("en-IN")}`,
      `Date: ${formatDate(b.billDate)}`,
      b.status ? `Status: ${b.status}` : null
    ].filter(Boolean).join("\n");

    const result = await shareText(summary, `Purchase Bill ${b.invoiceNumber || ""}`);
    if (result === "copied") toast.success("Bill details copied to clipboard!");
    else if (result === "unsupported") toast.error("Sharing is not supported in this browser");
    // "shared" and "cancelled" need no toast — the OS share sheet already gave feedback.
  };

  const handlePrint = () => {
    setPreviewAutoAction("print");
    setPreviewBill(buildDraftBillPreview());
  };

  const handleSave = async (confirmDuplicate = false) => {
    if (!selectedVendor) { toast.error("Please select a vendor"); return; }
    if (!billDate) { toast.error("Bill Date / Invoice Date is required"); return; }
    const validItems = items.filter(i => i.name && i.qty > 0);
    if (validItems.length === 0) { toast.error("Add at least one item"); return; }
    if (!isFromOrder) {
      const badHsn = validItems.find(i => i.hsnCode?.trim() && hsnError(i.hsnCode.trim()));
      if (badHsn) { toast.error(`${badHsn.name}: ${hsnError(badHsn.hsnCode!.trim())}`); return; }
    }
    setSaving(true);
    try {
      const saved = await vendorInvoicesApi.create({
        vendorId: selectedVendor.id,
        poId: sourcePoId || undefined,
        grnId: sourceGrnId || undefined,
        invoiceNumber: billNumber.trim() && billNumber !== "Auto" ? billNumber.trim() : undefined,
        billDate,
        confirmDuplicate: confirmDuplicate || undefined,
        paymentType,
        amount: finalTotal,
        subtotal: subtotal,
        taxAmount: totalTax,
        discountAmount: safeDiscount,
        freightCost: safeFreight,
        items: validItems.map(i => {
          const row = computeRow(i, priceMode);
          return {
            name: i.name, qty: i.qty, unit: i.unit,
            hsnCode: i.hsnCode?.trim() || undefined,
            inventoryItemId: i.inventoryItemId, productId: i.productId, isBulk: i.isBulk,
            rate: rateBeforeTax(i, priceMode), taxPct: i.taxPct, taxAmount: row.taxAmt, amount: row.amount,
          };
        }),
        ...(isFromOrder ? {} : {
          purchaseType: orderDetails.purchaseType,
          poDate: orderDetails.poDate || undefined,
          expectedDeliveryDate: orderDetails.expectedDeliveryDate || undefined,
          paymentTerms: orderDetails.paymentTerms,
          warehouseId: orderDetails.warehouseId || undefined,
          vendorNotes: termsText || undefined,
          internalNotes: description || undefined,
          stateOfSupply: placeOfSupply || undefined,
          roundOff,
        }),
      });
      if (files.hasPending && saved.data?.id) await files.flush(saved.data.id);
      toast.success("Bill saved successfully");
      setView("list");
      fetchData();
    } catch (e: any) {
      if (e?.response?.data?.code === "POSSIBLE_DUPLICATE_BILL") {
        setSaving(false);
        if (window.confirm(`${e.response.data.error}\n\nSave this as another bill? It will add to what you owe this vendor.`)) await handleSave(true);
        return;
      }
      toast.error(e?.response?.data?.error || "Failed to save bill");
    } finally { setSaving(false); }
  };

  const getFilteredAccounts = () => {
    if (paymentMode === "CASH") {
      return accounts.filter(a => a.type === "CASH");
    } else {
      return accounts.filter(a => a.type === "BANK" || a.type === "UPI");
    }
  };

  const handlePaymentModeChange = (mode: string) => {
    setPaymentMode(mode);
    const filtered = mode === "CASH" 
      ? accounts.filter(a => a.type === "CASH")
      : accounts.filter(a => a.type === "BANK" || a.type === "UPI");
    
    const isStillValid = filtered.some(a => a.id === paymentAccount);
    if (!isStillValid) {
      setPaymentAccount("");
    }
  };

  const handleMakePayment = async () => {
    if (!paymentBill || !paymentAccount) {
      if (accounts.length === 0) {
        toast.error("No account found. Please add a financial account first.");
        setShowAccountModal(true);
        return;
      }
      return toast.error("Please select an account.");
    }
    if (!paymentAmount || isNaN(Number(paymentAmount)) || Number(paymentAmount) <= 0) return toast.error("Valid amount required.");

    const outstanding = paymentBill.outstanding ?? Math.max(0, (paymentBill.amount || 0) - (paymentBill.advanceApplied || 0) - (paymentBill.paidAmount || 0));
    if (Number(paymentAmount) > outstanding + 0.01) {
      return toast.error(`Payment amount of ₹${paymentAmount} cannot exceed outstanding balance of ₹${outstanding.toFixed(2)}.`);
    }
    
    try {
      setSubmittingPayment(true);
      await vendorsApi.recordPayment(paymentBill.vendorId, {
        amount: Number(paymentAmount),
        note: paymentNote || `Payment for ${paymentBill.invoiceNumber || 'Bill'}`,
        accountId: paymentAccount,
        paymentMode,
        type: "PAYMENT",
        vendorInvoiceId: paymentBill.id,
        idempotencyKey: paymentIdempotencyKey
      });
      toast.success("Payment recorded successfully");
      setShowPaymentModal(false);
      fetchData();
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.response?.data?.error || "Failed to record payment");
    } finally {
      setSubmittingPayment(false);
    }
  };

  const openPaymentModal = async (bill: any) => {
    setPaymentBill(bill);
    setPaymentIdempotencyKey(`bill-${bill.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    const outstanding = bill.outstanding ?? Math.max(0, (bill.amount || 0) - (bill.advanceApplied || 0) - (bill.paidAmount || 0));
    setPaymentAmount(outstanding.toString());
    setPaymentNote(`Payment for ${bill.invoiceNumber || 'Bill'}`);
    setPaymentMode("CASH");
    if (accounts.length > 0) setPaymentAccount(accounts[0].id);
    setShowPaymentModal(true);
  };

  // While a vendor is selected its own name is in the box: list all vendors
  // then, otherwise filter (trimmed, case-insensitive) on name / code / GSTIN / phone.
  const vendorQuery = selectedVendor && vendorSearch === selectedVendor.name ? "" : vendorSearch;
  const filteredVendors = dedupeById(vendors).filter(v =>
    matchesSearch(vendorQuery, v.name, v.vendorCode, v.gstNumber, v.contact, v.phone)
  );

  const filtered = bills.filter(b => {
    const matchSearch = !search ||
      b.invoiceNumber?.toLowerCase().includes(search.trim().toLowerCase()) ||
      b.vendor?.name?.toLowerCase().includes(search.trim().toLowerCase());
    const matchStatus = statusFilter === "ALL" || b.status === statusFilter;
    const targetDate = b.billDate || b.invoiceDate;
    let matchDate = true;
    if (targetDate) {
      const bD = typeof targetDate === "string" ? targetDate.split("T")[0] : new Date(targetDate).toISOString().split("T")[0];
      if (dateFrom && bD < dateFrom) matchDate = false;
      if (dateTo && bD > dateTo) matchDate = false;
    }
    return matchSearch && matchStatus && matchDate;
  });

  const totalBillAmt = filtered.reduce((s, b) => s + (b.amount || 0), 0);
  const totalPaid = filtered.filter(b => b.status === "PAID" || b.status === "APPROVED").reduce((s, b) => s + (b.amount || 0), 0);
  const totalPending = filtered.filter(b => b.status === "PENDING").reduce((s, b) => s + (b.amount || 0), 0);

  // ══════════════════════════════════════════════════════════════════════════
  // CREATE VIEW
  // ══════════════════════════════════════════════════════════════════════════
  if (view === "create") {
    return (
      <div className="flex flex-col bg-gray-50 dark:bg-background text-gray-800 dark:text-foreground" style={{ height: "calc(100vh - 104px)" }}>
        {/* Top bar */}
        <div className="bg-white dark:bg-card border-b border-gray-200 dark:border-white/5 px-6 py-3 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <button onClick={() => setView("list")} className="p-1.5 hover:bg-gray-100 dark:hover:bg-white/5 rounded-lg text-gray-500 dark:text-slate-400 transition-colors">
              <ArrowLeft size={17} />
            </button>
            <h2 className="text-base font-semibold text-gray-800 dark:text-white">New Purchase Bill</h2>
          </div>
          <span className="text-xs text-gray-400 dark:text-slate-500">Bill No: <span className="text-orange-500 font-semibold">{billNumber}</span></span>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto min-h-0 px-4 sm:px-6 py-4 sm:py-5 space-y-4 custom-scrollbar w-full min-w-0">

          {!sourceGrnId && (
            <p role="note" className="rounded-lg border border-amber-200 dark:border-amber-500/20 bg-amber-50 dark:bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              {sourcePoId
                ? "This enters the vendor's bill number and date on the bill made by this order's GRN. Without a GRN there is nothing to bill."
                : "This bill adds no stock. For goods received on a GRN, the bill is already made: open it from the GRN instead of typing it here."}
            </p>
          )}

          {/* Vendor + Bill Details */}
          <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 p-4 sm:p-5 shadow-sm w-full min-w-0">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-8 w-full min-w-0">
              {/* Left: Vendor */}
              <div className="space-y-3 min-w-0">
                <div>
                  <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">Vendor / Party *</label>
                  <div>
                    <SearchAutocomplete<any>
                      id="bill-vendor-search"
                      label="Vendor / Party"
                      placeholder="Search vendor name, code, GSTIN or phone..."
                      minChars={0}
                      disabled={isLockedFromGrn}
                      value={vendorSearch}
                      onInputChange={text => {
                        setVendorSearch(text);
                        // Editing the text un-selects the vendor: the saved
                        // vendorId must always match the name shown.
                        if (selectedVendor && text !== selectedVendor.name) { setSelectedVendor(null); setVendorPhone(""); }
                      }}
                      onClear={() => { setVendorSearch(""); setSelectedVendor(null); setVendorPhone(""); }}
                      options={filteredVendors}
                      getOptionKey={v => v.id}
                      inputClassName="border-gray-300 text-sm"
                      onSelect={v => {
                        setSelectedVendor(v);
                        setVendorSearch(v.name);
                        setVendorPhone(v.contact || v.phone || "");
                      }}
                      renderOption={v => (
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-gray-800 dark:text-white truncate">{v.name}</div>
                            <div className="text-xs text-gray-400 dark:text-slate-500 truncate">
                              {[v.vendorCode, v.contact || v.phone].filter(Boolean).join(" · ") || "—"}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-[10px] font-mono text-gray-400">{v.gstNumber || "Unregistered"}</div>
                            {v.status && v.status !== "ACTIVE" && <div className="text-[10px] font-bold text-rose-600">{v.status}</div>}
                          </div>
                        </div>
                      )}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">Phone</label>
                  <input
                    className="w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-white/5 placeholder-gray-400 dark:placeholder-slate-500 transition-colors"
                    placeholder="Phone Number"
                    value={vendorPhone}
                    onChange={e => setVendorPhone(e.target.value)}
                  />
                </div>
              </div>

              {/* Right: Bill Details */}
              <div className="space-y-3 min-w-0">
                <div className="flex items-center justify-between">
                  <label htmlFor="vendor-bill-number" className="text-xs font-medium text-gray-500 dark:text-slate-400">Vendor&apos;s Bill No.</label>
                  <input
                    id="vendor-bill-number"
                    value={billNumber === "Auto" ? "" : billNumber}
                    onChange={e => setBillNumber(e.target.value || "Auto")}
                    placeholder="Auto"
                    maxLength={60}
                    title="The number printed on the vendor's bill. Leave it empty to number it automatically."
                    className="w-48 border border-gray-300 dark:border-white/10 rounded-lg px-3 py-1.5 bg-white dark:bg-white/5 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 transition-colors"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-gray-500 dark:text-slate-400">Bill Date <span className="text-rose-500 font-bold">*</span></span>
                  <div className="relative" ref={calendarRef}>
                    <div className="flex items-center gap-2 border border-gray-300 dark:border-white/10 rounded-lg px-3 py-1.5 bg-white dark:bg-white/5 hover:border-orange-400 transition-colors w-48 justify-between">
                      <button
                        type="button"
                        onClick={() => setShowCalendar(v => !v)}
                        className="text-sm text-gray-700 dark:text-white text-left outline-none truncate"
                      >
                        {billDate ? formatDate(billDate) : "Select Date"}
                      </button>
                      <div className="flex items-center gap-1.5 ml-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowCalendar(v => !v)}
                          className="text-orange-500 hover:text-orange-600 transition-colors"
                          title="Open Calendar"
                        >
                          <Calendar size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setBillDate(""); }}
                          className={clsx(
                            "text-gray-400 hover:text-gray-600 dark:hover:text-white transition-all",
                            billDate ? "opacity-100 cursor-pointer" : "opacity-0 pointer-events-none"
                          )}
                          title="Clear Date"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                    {showCalendar && (
                      <div className="absolute right-0 top-full mt-1 z-[200]">
                        <MiniCalendar value={billDate} onChange={setBillDate} onClose={() => setShowCalendar(false)} />
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-gray-500 dark:text-slate-400">State of Supply</span>
                  <select
                    aria-label="State of Supply"
                    value={placeOfSupply}
                    disabled={isFromOrder}
                    onChange={e => setStateOfSupply(e.target.value)}
                    className="border border-gray-300 dark:border-white/10 rounded-lg px-3 py-1.5 bg-white dark:bg-white/5 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 w-44 transition-colors"
                  >
                    <option value="" className="dark:bg-[#13151f]">Select</option>
                    {STATE_OPTIONS.map(s => <option key={s} value={s} className="dark:bg-[#13151f]">{s}</option>)}
                  </select>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-gray-500 dark:text-slate-400">Payment Type</span>
                  <div className="flex gap-2">
                    {(["CASH", "CREDIT"] as const).map(pt => (
                      <button key={pt} onClick={() => setPaymentType(pt)}
                        className={clsx("px-3 py-1 rounded-lg text-xs font-semibold border transition-colors",
                          paymentType === pt ? "bg-orange-500 text-white border-orange-500" : "bg-white dark:bg-white/5 text-gray-600 dark:text-slate-400 border-gray-300 dark:border-white/10 hover:border-gray-400 dark:hover:border-white/20"
                        )}
                      >{pt}</button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <BillOrderFields
              value={orderDetails}
              billDate={billDate}
              locked={isFromOrder}
              onChange={patch => setOrderDetails(prev => ({ ...prev, ...patch }))}
            />
          </div>

          {/* Items Table */}
          <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 overflow-hidden shadow-sm w-full min-w-0">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 dark:border-white/5 bg-gray-50/60 dark:bg-white/[0.02]">
              <span className="text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide">
                Items
                {isLockedFromGrn && (
                  <span className="ml-2 inline-flex items-center gap-1 normal-case text-[10px] font-semibold text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-900/40 rounded-full px-2 py-0.5">
                    Locked — matches approved GRN
                  </span>
                )}
              </span>
              <div className="relative" ref={priceDropRef}>
                <button onClick={() => { if (!isLockedFromGrn) setShowPriceDrop(v => !v); }}
                  disabled={isLockedFromGrn}
                  className={clsx(
                    "flex items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-slate-300 border border-gray-300 dark:border-white/10 rounded-lg px-2.5 py-1 bg-white dark:bg-white/5 transition-colors",
                    isLockedFromGrn ? "cursor-not-allowed opacity-70" : "hover:border-gray-400 dark:hover:border-white/20"
                  )}
                >
                  Price: {priceMode === "without_tax" ? "Excl. Tax" : "Incl. Tax"}
                  {!isLockedFromGrn && <ChevronDown size={11} />}
                </button>
                {!isLockedFromGrn && showPriceDrop && (
                  <div className="absolute top-full right-0 mt-1 bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-lg shadow-lg text-xs w-44 z-50 overflow-hidden">
                    <button className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/5 text-gray-700 dark:text-slate-200" onClick={() => { setPriceMode("without_tax"); setShowPriceDrop(false); }}>Excl. Tax (Without Tax)</button>
                    <button className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/5 text-gray-700 dark:text-slate-200" onClick={() => { setPriceMode("with_tax"); setShowPriceDrop(false); }}>Incl. Tax (With Tax)</button>
                  </div>
                )}
              </div>
            </div>

            <div className="overflow-x-auto custom-scrollbar w-full max-w-full">
              <table className="w-full text-sm border-collapse min-w-[880px]">
                <thead>
                  <tr className="bg-gray-50 dark:bg-white/[0.02] border-b border-gray-200 dark:border-white/5 text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase">
                    <th className="w-8 px-3 py-2.5 text-center">#</th>
                    <th className="px-3 py-2.5 text-left">Item / Description</th>
                    <th className="w-28 px-2 py-2.5 text-left">HSN Code</th>
                    <th className="w-16 px-2 py-2.5 text-center">Qty</th>
                    <th className="w-20 px-2 py-2.5 text-center">Unit</th>
                    <th className="w-28 px-3 py-2.5 text-right">Price/Unit</th>
                    <th className="w-36 px-2 py-2.5 text-center">Tax</th>
                    <th className="w-24 px-3 py-2.5 text-right">Amount</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                  {items.map((item, idx) => {
                    const { amount } = computeRow(item, priceMode);
                    return (
                      <tr key={item.id} className="border-b border-gray-100 dark:border-white/5 hover:bg-orange-50/30 dark:hover:bg-white/[0.02] group">
                        <td className="px-3 py-2.5 text-center text-xs text-gray-400 dark:text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-2">
                          <BillItemName
                            value={item.name}
                            options={purchaseItems}
                            disabled={isLockedFromGrn}
                            onType={name => typeItemName(idx, name)}
                            onPick={m => pickItem(idx, m)}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            aria-label="HSN Code"
                            inputMode="numeric"
                            maxLength={8}
                            placeholder="HSN"
                            value={item.hsnCode || ""}
                            disabled={isFromOrder}
                            onChange={e => updateItem(idx, "hsnCode", e.target.value.replace(/\D/g, ""))}
                            className="w-full text-sm text-gray-700 dark:text-white outline-none bg-transparent placeholder-gray-400 dark:placeholder-slate-500 disabled:cursor-not-allowed disabled:opacity-70"
                          />
                        </td>
                        <td className="px-2 py-2.5">
                          <input
                            type="number" min={0}
                            value={item.qty}
                            disabled={isLockedFromGrn}
                            onChange={e => updateItem(idx, "qty", Number(e.target.value))}
                            className="w-full text-sm text-gray-700 dark:text-white text-center outline-none bg-transparent disabled:cursor-not-allowed disabled:opacity-70"
                          />
                        </td>
                        <td style={{ position: "relative", overflow: "visible" }} className="unit-dropdown-container">
                          <button
                            disabled={isLockedFromGrn}
                            className={clsx(
                              "w-full flex items-center justify-center gap-0.5 px-2 py-2.5 text-xs text-gray-700 dark:text-slate-300",
                              isLockedFromGrn ? "cursor-not-allowed opacity-70" : "hover:bg-gray-50 dark:hover:bg-white/5"
                            )}
                            onClick={e => {
                              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                              setUnitDropRect({ top: rect.bottom + window.scrollY, left: rect.left + window.scrollX });
                              setOpenUnitDrop(v => v === item.id ? null : item.id);
                            }}
                          >
                            <span>{UNITS.find(u => u.code === item.unit)?.short ?? item.unit}</span>
                            {!isLockedFromGrn && <ChevronDown size={9} className="text-gray-400 shrink-0" />}
                          </button>
                          {!isLockedFromGrn && openUnitDrop === item.id && unitDropRect && (
                            <div className="bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-xl shadow-2xl overflow-y-auto"
                              style={{ position: "fixed", top: unitDropRect.top + 2, left: unitDropRect.left, width: 180, maxHeight: 220, zIndex: 9999 }}
                            >
                              {getUnitOptions(item).map(u => (
                                <button key={u.code}
                                  className={clsx("w-full text-left px-3 py-2 text-xs border-b border-gray-50 dark:border-white/5 last:border-0 hover:bg-orange-50 dark:hover:bg-white/5",
                                    item.unit === u.code ? "text-orange-600 dark:text-orange-400 font-semibold bg-orange-50 dark:bg-white/5" : "text-gray-700 dark:text-slate-300"
                                  )}
                                  onMouseDown={() => { updateItem(idx, "unit", u.code); setOpenUnitDrop(null); }}
                                >
                                  <span className="font-medium">{u.short}</span>
                                  <span className="text-gray-400 dark:text-slate-500 ml-1">– {u.label}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="number" min={0}
                            value={item.rate || ""}
                            placeholder="0"
                            disabled={isLockedFromGrn}
                            onChange={e => updateItem(idx, "rate", Number(e.target.value))}
                            className="w-full text-sm text-gray-700 dark:text-white text-right outline-none bg-transparent disabled:cursor-not-allowed disabled:opacity-70"
                          />
                        </td>
                        <td className="px-2 py-2.5">
                          <select
                            value={item.taxLabel}
                            disabled={isLockedFromGrn}
                            onChange={e => {
                              const label = e.target.value;
                              const opt = TAX_OPTIONS.find(o => o.label === label);
                              updateItem(idx, "taxLabel", label);
                              updateItem(idx, "taxPct", opt?.value ?? 0);
                            }}
                            className="w-full text-xs text-gray-700 dark:text-white outline-none bg-transparent cursor-pointer disabled:cursor-not-allowed disabled:opacity-70"
                          >
                            {!TAX_OPTIONS.some(t => t.label === item.taxLabel) && <option value={item.taxLabel} className="dark:bg-[#13151f]">{item.taxLabel}</option>}
                            {TAX_OPTIONS.map((t, i) => <option key={i} value={t.label} className="dark:bg-[#13151f]">{t.label}</option>)}
                          </select>
                        </td>
                        <td className="px-3 py-2.5 text-right text-sm font-medium text-gray-800 dark:text-white">
                          {amount > 0 ? amount.toFixed(2) : "—"}
                        </td>
                        <td className="pr-2">
                          {!isLockedFromGrn && (
                            <button onClick={() => removeRow(idx)}
                              className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 transition-opacity p-1"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-2.5 border-t border-gray-100 dark:border-white/5 flex items-center justify-between bg-gray-50/40 dark:bg-white/[0.01]">
              {isLockedFromGrn ? <span /> : (
                <button onClick={addRow}
                  className="flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:text-orange-700 border border-orange-200 dark:border-orange-900/40 px-3 py-1.5 rounded-lg transition-colors"
                >
                  <Plus size={13} /> Add Row
                </button>
              )}
              <span className="text-xs text-gray-500 dark:text-slate-400">
                Total Tax: <span className="font-semibold text-gray-700 dark:text-slate-200">₹ {totalTax.toFixed(2)}</span>
              </span>
            </div>
          </div>

          {/* Notes + Summary */}
          <div className="flex flex-col lg:flex-row gap-4 items-stretch lg:items-start pb-2 w-full min-w-0">
            <div className="flex-1 space-y-2.5 min-w-0">
              <div className="flex flex-wrap gap-2">
                {!showTerms && (
                  <button onClick={() => setShowTerms(true)} className="flex items-center gap-2 text-xs text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-white border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 rounded-lg px-3 py-2 transition-colors">
                    <AlignLeft size={13} /> Add Terms &amp; Conditions
                  </button>
                )}
                {!showDesc && (
                  <button onClick={() => setShowDesc(true)} className="flex items-center gap-2 text-xs text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-white border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 rounded-lg px-3 py-2 transition-colors">
                    <FileText size={13} /> Add Description
                  </button>
                )}
              </div>

              {showTerms && (
                <div className="relative">
                  <textarea readOnly={isFromOrder} value={termsText} onChange={e => setTermsText(e.target.value)} rows={3} placeholder="Terms and conditions..." className="w-full text-xs text-gray-700 dark:text-white border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 rounded-lg px-3 py-2 outline-none resize-none" />
                  <button type="button" onClick={() => { setTermsText(""); setShowTerms(false); }} className="absolute top-2 right-2 text-gray-400 hover:text-red-500"><X size={12} /></button>
                </div>
              )}

              {showDesc && (
                <div className="relative">
                  <textarea readOnly={isFromOrder} value={description} onChange={e => setDescription(e.target.value)} rows={3} placeholder="Description..." className="w-full text-xs text-gray-700 dark:text-white border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 rounded-lg px-3 py-2 outline-none resize-none" />
                  <button type="button" onClick={() => { setDescription(""); setShowDesc(false); }} className="absolute top-2 right-2 text-gray-400 hover:text-red-500"><X size={12} /></button>
                </div>
              )}

              <div className="space-y-2">
                {files.inputs}
                <button type="button" onClick={files.pickDocument} className="flex items-center gap-2 text-xs text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-white border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 rounded-lg px-3 py-2 transition-colors">
                  <Paperclip size={13} /> Attach File (vendor&apos;s bill)
                </button>
                <AttachmentList items={files.items} busy={files.busy} onOpen={files.open} onRemove={files.remove} />
              </div>
            </div>

            {/* Summary Panel */}
            <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 p-4 w-full lg:w-72 shrink-0 space-y-2.5 shadow-sm">
              <div className="flex justify-between items-center text-sm text-gray-600 dark:text-slate-300">
                <span className="font-medium">Subtotal</span>
                <span className="font-semibold text-gray-900 dark:text-white">₹ {subtotal.toFixed(2)}</span>
              </div>

              {safeDiscount > 0 && (
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-600 dark:text-slate-300 font-medium">Discount</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">- ₹ {safeDiscount.toFixed(2)}</span>
                </div>
              )}

              <GstLines tax={totalTax} place={vendorState} seller={placeOfSupply} />

              {safeFreight > 0 && (
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-600 dark:text-slate-300 font-medium">Freight / Shipment</span>
                  <span className="font-semibold text-gray-900 dark:text-white">+ ₹ {safeFreight.toFixed(2)}</span>
                </div>
              )}

              <div className="flex justify-between items-center text-sm text-gray-500 dark:text-slate-400 border-t border-gray-100 dark:border-white/5 pt-2">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={roundOffEnabled} disabled={isFromOrder} onChange={e => setRoundOffEnabled(e.target.checked)} className="w-3.5 h-3.5 accent-orange-500" />
                  <span className="text-xs font-medium">Round Off</span>
                </label>
                <span className="text-xs font-mono">{roundOff >= 0 ? "+" : ""}{roundOff.toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center border-t border-gray-200 dark:border-white/10 pt-2.5">
                <span className="text-sm font-bold text-gray-800 dark:text-white">Total</span>
                <span className="text-xl font-black text-orange-500">₹ {finalTotal.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="bg-white dark:bg-card border-t border-gray-200 dark:border-white/5 px-6 py-3 flex items-center justify-end gap-3 shrink-0">
          <button onClick={() => setView("list")} className="px-4 py-2 text-sm text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-white border border-gray-200 dark:border-white/10 rounded-lg">
            Cancel
          </button>
          <div className="relative" ref={shareDropRef}>
            <div className="flex rounded-lg overflow-hidden">
              <button 
                type="button"
                onClick={() => handleShare()}
                className="px-4 py-2 text-sm font-semibold text-white bg-orange-500 hover:bg-orange-600 border-r border-orange-400 flex items-center gap-1.5"
              >
                <Share2 size={13} /> Share
              </button>
              <button 
                type="button"
                onClick={() => setShowShareDrop(v => !v)}
                className="px-2 py-2 text-sm text-white bg-orange-500 hover:bg-orange-600"
              >
                <ChevronDown size={14} />
              </button>
            </div>
            {showShareDrop && (
              <div className="absolute bottom-full right-0 mb-1 bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-lg shadow-lg text-sm min-w-[160px] z-50 py-1 overflow-hidden">
                <button 
                  type="button"
                  onClick={() => { setShowShareDrop(false); handlePrint(); }} 
                  className="w-full px-4 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/5 text-gray-700 dark:text-slate-200 flex items-center gap-2"
                >
                  <Printer size={13} /> Print
                </button>
                <button
                  type="button"
                  onClick={() => { setShowShareDrop(false); handleDownloadPdf(); }}
                  className="w-full px-4 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/5 text-gray-700 dark:text-slate-200 flex items-center gap-2"
                >
                  <Download size={13} /> Download
                </button>
              </div>
            )}
          </div>
          <button onClick={() => handleSave()} disabled={saving}
            className="px-6 py-2 text-sm font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-lg disabled:opacity-60 transition-colors"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>

        {/* Print/Download from the Share dropdown above only set state —
            this create view has its own separate `return`, so without its
            own copy of this block that state had nothing to render into and
            the dropdown looked like it did nothing. */}
        {previewBill && (
          <GSTInvoice
            order={{
              poNumber: previewBill.invoiceNumber || previewBill.billNumber,
              createdAt: previewBill.billDate || previewBill.invoiceDate,
              discount: previewBill.discount || previewBill.discountAmount || 0,
              discountAmount: previewBill.discountAmount || previewBill.discount || 0,
              freight: previewBill.freight || previewBill.freightCost || 0,
              freightCost: previewBill.freightCost || previewBill.freight || 0,
              items: mapBillToInvoiceItems(previewBill),
            // The tax as it was saved, not worked out again from today's vendor record.
            interState: previewBill.interState ?? (Number(previewBill.igst) > 0 ? true : Number(previewBill.cgst) > 0 ? false : undefined),
            }}
            terms={
              previewBill.procurementOrder?.vendorNotes
                ? [previewBill.procurementOrder.vendorNotes]
                : previewBill.procurementOrder?.deliveryInstructions
                ? [previewBill.procurementOrder.deliveryInstructions]
                : previewBill.termsAndConditions
                ? [previewBill.termsAndConditions]
                : termsText
                ? [termsText]
                : undefined
            }
            notes={
              previewBill.procurementOrder?.internalNotes ||
              previewBill.procurementOrder?.notes ||
              previewBill.description ||
              description ||
              undefined
            }
            vendor={previewBill.vendor || selectedVendor || { name: previewBill.vendorSearch || "Vendor" }}
            companyDetails={companyProfile || FALLBACK_COMPANY} sellerFranchiseId={previewBill.vendor?.franchiseId}
            documentType="PURCHASE_INVOICE"
          savedGrandTotal={Number(previewBill.amount) || undefined}
            autoAction={previewAutoAction}
            onClose={() => { setPreviewBill(null); setPreviewAutoAction(undefined); }}
          />
        )}
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LIST VIEW
  // ══════════════════════════════════════════════════════════════════════════
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-background text-gray-800 dark:text-foreground">
      {/* Page Header Toolbar */}
      <div className="bg-white dark:bg-card border-b border-gray-200 dark:border-white/5 px-4 sm:px-6 py-3 flex items-center justify-end">
        <button onClick={openCreate}
          className="flex items-center gap-1.5 bg-[#f58220] hover:bg-[#e8740e] text-white px-4 py-2 rounded-lg text-sm font-bold shadow-sm transition-all"
        >
          <Plus className="h-4 w-4" /> Add Purchase Bill
        </button>
      </div>

      <div className="w-full min-w-0 px-4 sm:px-6 py-4 sm:py-5 space-y-4">
        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 w-full">
          {[
            { label: "Total Purchases",  value: `₹ ${totalBillAmt.toLocaleString("en-IN")}`,  dot: "bg-blue-500",    color: "text-gray-900 dark:text-white" },
            { label: "Paid",             value: `₹ ${totalPaid.toLocaleString("en-IN")}`,     dot: "bg-emerald-500", color: "text-emerald-700 dark:text-emerald-400" },
            { label: "Pending Payment",  value: `₹ ${totalPending.toLocaleString("en-IN")}`,  dot: "bg-amber-500",   color: "text-amber-700 dark:text-amber-400" },
          ].map(s => (
            <div key={s.label} className="bg-white dark:bg-card rounded-lg border border-gray-200 dark:border-white/5 px-4 py-3 flex items-center gap-3 shadow-sm">
              <div className={clsx("w-2.5 h-2.5 rounded-full shrink-0", s.dot)} />
              <div>
                <p className="text-xs text-gray-500 dark:text-slate-400">{s.label}</p>
                <p className={clsx("text-lg font-bold", s.color)}>{s.value}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-end gap-3 w-full">
          <div className="relative w-full sm:w-[320px] sm:flex-none lg:w-[360px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input aria-label="Search bill no. or vendor" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search bill no. or vendor..."
              className="w-full pl-9 pr-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg text-sm outline-none focus:border-[#f58220] bg-white dark:bg-card text-gray-800 dark:text-white placeholder:text-gray-400 dark:placeholder:text-slate-500"
            />
            {search && (
              <X 
                size={14} 
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer hover:text-slate-600 dark:hover:text-slate-200 transition-colors" 
                onClick={() => setSearch("")} 
              />
            )}
          </div>

          <div className="flex items-center bg-white dark:bg-card border border-gray-200 dark:border-white/10 rounded-lg p-1 text-xs gap-1">
            {["ALL", "PENDING", "PAID"].map(st => (
              <button key={st} onClick={() => setStatusFilter(st)}
                className={clsx("px-3 py-1 rounded font-semibold transition-colors",
                  statusFilter === st ? "bg-[#f58220] text-white" : "text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-white/5"
                )}
              >{st === "ALL" ? "All" : st.charAt(0) + st.slice(1).toLowerCase()}</button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <div className="relative" ref={fromCalRef}>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-card border border-gray-200 dark:border-white/10 rounded-lg text-xs font-medium text-gray-700 dark:text-slate-300 hover:border-[#f58220] transition-colors">
                <button
                  type="button"
                  onClick={() => { setShowFromCal(v => !v); setShowToCal(false); }}
                  className="outline-none"
                >
                  {dateFrom ? fmtD(dateFrom) : "From Date"}
                </button>
                <div className="flex items-center gap-1 ml-auto">
                  <button
                    type="button"
                    onClick={() => { setShowFromCal(v => !v); setShowToCal(false); }}
                    className="text-[#f58220]"
                    title="Choose from date"
                  >
                    <Calendar size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setDateFrom(""); }}
                    className={clsx(
                      "text-gray-400 hover:text-gray-600 dark:hover:text-white transition-all",
                      dateFrom ? "opacity-100 cursor-pointer" : "opacity-0 pointer-events-none"
                    )}
                    title="Clear from date"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
              {showFromCal && (
                <div className="absolute left-0 top-full mt-1 z-50">
                  <MiniCalendar value={dateFrom} onChange={v => { setDateFrom(v); setShowFromCal(false); }} onClose={() => setShowFromCal(false)} />
                </div>
              )}
            </div>
            <span className="text-xs text-gray-400 dark:text-slate-500">to</span>
            <div className="relative" ref={toCalRef}>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-card border border-gray-200 dark:border-white/10 rounded-lg text-xs font-medium text-gray-700 dark:text-slate-300 hover:border-[#f58220] transition-colors">
                <button
                  type="button"
                  onClick={() => { setShowToCal(v => !v); setShowFromCal(false); }}
                  className="outline-none"
                >
                  {dateTo ? fmtD(dateTo) : "To Date"}
                </button>
                <div className="flex items-center gap-1 ml-auto">
                  <button
                    type="button"
                    onClick={() => { setShowToCal(v => !v); setShowFromCal(false); }}
                    className="text-[#f58220]"
                    title="Choose to date"
                  >
                    <Calendar size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setDateTo(""); }}
                    className={clsx(
                      "text-gray-400 hover:text-gray-600 dark:hover:text-white transition-all",
                      dateTo ? "opacity-100 cursor-pointer" : "opacity-0 pointer-events-none"
                    )}
                    title="Clear to date"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
              {showToCal && (
                <div className="absolute left-0 top-full mt-1 z-50">
                  <MiniCalendar value={dateTo} onChange={v => { setDateTo(v); setShowToCal(false); }} onClose={() => setShowToCal(false)} />
                </div>
              )}
            </div>
          </div>

          <button onClick={fetchData} className="p-2 border border-gray-200 dark:border-white/10 bg-white dark:bg-card rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-white transition-colors self-end sm:self-auto" title="Refresh">
            <RefreshCw className={clsx("h-4 w-4", loading && "animate-spin")} />
          </button>
        </div>

        {/* Table */}
        {loading ? (
          <div className="p-12 text-center text-sm text-gray-400 dark:text-slate-500">Loading bills...</div>
        ) : filtered.length === 0 ? (
          <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 p-12 text-center shadow-sm">
            <Receipt className="h-10 w-10 text-gray-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="text-sm font-semibold text-gray-600 dark:text-slate-300 mb-1">No Purchase Bills Found</p>
            <p className="text-xs text-gray-400 dark:text-slate-500 mb-4">Create your first bill to get started.</p>
            <button onClick={openCreate} className="inline-flex items-center gap-1.5 bg-[#f58220] hover:bg-[#e8740e] text-white px-4 py-2 rounded-lg text-xs font-bold transition-all">
              <Plus className="h-4 w-4" /> Add Purchase Bill
            </button>
          </div>
        ) : (
          <div className="bg-white dark:bg-card rounded-2xl border border-gray-200 dark:border-white/5 overflow-hidden shadow-sm w-full min-w-0">
            <div className="overflow-x-auto custom-scrollbar w-full max-w-full">
              <table className="w-full table-auto text-sm min-w-[840px]">
              <thead>
                <tr className="border-b border-gray-200 dark:border-white/5 bg-gray-50/50 dark:bg-white/[0.02] text-left text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Bill No.</th>
                  <th className="px-4 py-3">Vendor</th>
                  <th className="px-4 py-3">Payment Type</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                {filtered.map(b => {
                  const style = STATUS_STYLES[b.status] || { label: b.status, color: "text-gray-600 dark:text-slate-400", bg: "bg-gray-50 dark:bg-white/5", border: "border-gray-200 dark:border-white/10" };
                  return (
                    <tr key={b.id} className="hover:bg-gray-50/50 dark:hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3 text-xs text-gray-500 dark:text-slate-400">
                        {formatDate(b.billDate)}
                      </td>
                      <td 
                        onClick={() => { setPreviewAutoAction(undefined); setPreviewBill(b); }}
                        className="px-4 py-3 text-xs font-bold text-gray-800 dark:text-white hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                      >
                        {b.invoiceNumber || "—"}
                      </td>
                      <td className="px-4 py-3 text-sm font-medium text-gray-800 dark:text-slate-200">
                        {b.vendor?.name || "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600 dark:text-slate-400">
                        {b.paymentType || "Cash"}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-gray-800 dark:text-white">
                        ₹ {(b.amount || 0).toLocaleString("en-IN")}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={clsx("inline-block px-2 py-0.5 rounded text-[11px] font-semibold border", style.color, style.bg, style.border)}>
                          {style.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {b.status !== "PAID" && (b.outstanding ?? 0) > 0.01 && (
                            <button onClick={() => openPaymentModal(b)} className="px-3 py-1 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 font-semibold rounded text-xs transition-colors">
                              Make Payment
                            </button>
                          )}
                          <button 
                            type="button"
                            onClick={() => { setPreviewAutoAction(undefined); setPreviewBill(b); }} 
                            className="p-1 text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 hover:bg-gray-100 dark:hover:bg-white/5 rounded transition-colors" 
                            title="View Purchase Bill"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setFilesBill(b)}
                            className="p-1 text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 hover:bg-gray-100 dark:hover:bg-white/5 rounded transition-colors"
                            title="Attachments"
                          >
                            <Paperclip className="h-4 w-4" />
                          </button>
                          <button 
                            type="button"
                            onClick={() => handleDownloadPdf(b)} 
                            className="p-1 text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 hover:bg-gray-100 dark:hover:bg-white/5 rounded transition-colors" 
                            title="Download PDF"
                          >
                            <Printer className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </div>
        )}
      </div>

      {previewBill && (
        <GSTInvoice
          order={{
            poNumber: previewBill.invoiceNumber || previewBill.billNumber,
            createdAt: previewBill.billDate || previewBill.invoiceDate,
            discount: previewBill.discount || previewBill.discountAmount || 0,
            discountAmount: previewBill.discountAmount || previewBill.discount || 0,
            freight: previewBill.freight || previewBill.freightCost || 0,
            freightCost: previewBill.freightCost || previewBill.freight || 0,
            items: mapBillToInvoiceItems(previewBill),
            // The tax as it was saved, not worked out again from today's vendor record.
            interState: previewBill.interState ?? (Number(previewBill.igst) > 0 ? true : Number(previewBill.cgst) > 0 ? false : undefined),
          }}
          terms={
            previewBill.procurementOrder?.vendorNotes
              ? [previewBill.procurementOrder.vendorNotes]
              : previewBill.procurementOrder?.deliveryInstructions
              ? [previewBill.procurementOrder.deliveryInstructions]
              : previewBill.termsAndConditions
              ? [previewBill.termsAndConditions]
              : undefined
          }
          notes={
            previewBill.procurementOrder?.internalNotes ||
            previewBill.procurementOrder?.notes ||
            previewBill.description ||
            undefined
          }
          vendor={previewBill.vendor || selectedVendor || { name: previewBill.vendorSearch || "Vendor" }}
          companyDetails={companyProfile || FALLBACK_COMPANY} sellerFranchiseId={previewBill.vendor?.franchiseId}
          documentType="PURCHASE_INVOICE"
          savedGrandTotal={Number(previewBill.amount) || undefined}
          autoAction={previewAutoAction}
          onClose={() => { setPreviewBill(null); setPreviewAutoAction(undefined); }}
        />
      )}

      {filesBill && <BillFilesModal bill={filesBill} onClose={() => setFilesBill(null)} />}

      <Modal
        isOpen={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        title="Make Payment"
        size="md"
        footer={
          <>
            <button onClick={() => setShowPaymentModal(false)} className="px-4 py-2 text-sm font-semibold text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-white/5 rounded-lg">Cancel</button>
            <button onClick={handleMakePayment} disabled={submittingPayment} className="px-6 py-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold rounded-lg shadow disabled:opacity-50">
              {submittingPayment ? "Processing..." : "Save Payment"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase mb-1">Payment Amount</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-slate-400 font-medium">₹</span>
              <input type="number" value={paymentAmount} onChange={e => setPaymentAmount(e.target.value)}
                className="w-full pl-8 pr-4 py-2 border border-gray-200 dark:border-white/10 rounded-lg outline-none focus:border-orange-500 bg-gray-50 dark:bg-white/5 text-gray-800 dark:text-white"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase mb-1">Payment Mode</label>
              <select value={paymentMode} onChange={e => handlePaymentModeChange(e.target.value)} className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg outline-none focus:border-orange-500 bg-gray-50 dark:bg-white/5 text-gray-800 dark:text-white">
                <option value="CASH" className="dark:bg-[#13151f]">Cash</option>
                <option value="BANK_TRANSFER" className="dark:bg-[#13151f]">Bank Transfer</option>
                <option value="UPI" className="dark:bg-[#13151f]">UPI</option>
                <option value="CARD" className="dark:bg-[#13151f]">Card</option>
                <option value="CHEQUE" className="dark:bg-[#13151f]">Cheque</option>
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase">Source Account</label>
                <button
                  type="button"
                  onClick={() => setShowAccountModal(true)}
                  className="text-[10px] font-bold text-orange-600 hover:text-orange-700 flex items-center gap-0.5"
                >
                  + Add New
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={paymentAccount}
                  onChange={e => {
                    if (e.target.value === "ADD_NEW") {
                      setShowAccountModal(true);
                    } else {
                      setPaymentAccount(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg outline-none focus:border-orange-500 bg-gray-50 dark:bg-white/5 text-sm font-medium text-gray-700 dark:text-white"
                >
                  <option value="" className="dark:bg-[#13151f]">Select Account</option>
                  {getFilteredAccounts().map(a => (
                    <option key={a.id} value={a.id} className="dark:bg-[#13151f]">{a.name} ({a.type})</option>
                  ))}
                  <option value="ADD_NEW" className="font-bold text-orange-600 dark:bg-[#13151f]">+ Add New Account...</option>
                </select>
                <button
                  type="button"
                  onClick={() => setShowAccountModal(true)}
                  className="p-2 border border-gray-200 dark:border-white/10 hover:border-orange-500 hover:bg-orange-50 dark:hover:bg-white/5 text-gray-500 dark:text-slate-400 hover:text-orange-600 rounded-lg transition-all"
                  title="Add New Account"
                >
                  +
                </button>
              </div>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase mb-1">Payment Note</label>
            <input type="text" value={paymentNote} onChange={e => setPaymentNote(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg outline-none focus:border-orange-500 bg-gray-50 dark:bg-white/5 text-gray-800 dark:text-white"
              placeholder="e.g. Cleared via Cheque #1234"
            />
          </div>
        </div>
      </Modal>

      <AccountFormModal
        isOpen={showAccountModal}
        onClose={() => setShowAccountModal(false)}
        onSuccess={(acc) => {
          setAccounts(prev => [...prev, acc]);
          setPaymentAccount(acc.id);
        }}
      />
    </div>
  );
}
