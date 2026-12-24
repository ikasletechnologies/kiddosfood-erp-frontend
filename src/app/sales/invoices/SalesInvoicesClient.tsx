"use client";
import { InvoiceCards, InvoiceViewSwitcher, useInvoiceListView } from "@/components/sales/InvoiceListViews";
import InvoiceLotAllocation from "@/components/sales/InvoiceLotAllocation";
import InvoiceEWayBills from "@/components/sales/InvoiceEWayBills";
import InvoiceInventoryStatus from "@/components/sales/InvoiceInventoryStatus";
import EditInvoiceModal from "@/components/sales/EditInvoiceModal";


import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Receipt, Plus, Search, RefreshCw, X, User,
  Printer, ChevronDown, Trash2, Check, Share2, Calendar,
  AlignLeft, FileText, ArrowLeft, Truck, MoreVertical,
  Eye, Pencil, CreditCard, FileCheck, RotateCcw, Copy,
  FileSpreadsheet, Slash, AlertTriangle, Upload
} from "lucide-react";
import { clsx } from "clsx";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { customersApi, productsFullApi, draftsApi, franchiseApi, settingsApi, dealersApi, salesApi } from "@/lib/api";
import { useToast } from "@/context/ToastContext";
import { formatERPNumber, formatDate } from "@/lib/utils";
import api from "@/lib/api/base";
import AddPartyModal from "@/components/modals/AddPartyModal";
import AddInventoryProductForm from "@/components/modules/inventory/AddInventoryProductForm";
import GSTInvoice from "@/components/documents/GSTInvoice";
import { StateSelect } from "@/lib/party-form";
import { GST_OPTIONS, GstLines, PLACE_OF_SUPPLY_REQUIRED, knownState, gstLines, isInterState, placeOfSupplyOf, useSellerState } from "@/lib/place-of-supply";
import { exportReportToExcel } from "@/lib/excelExport";
import LotSelector, { LotLineControl } from "@/components/sales/LotSelector";
import { basePartyType, markedPrice, optionOfParty, PARTY_OPTION_LABEL, PartyOption, partyInOption, partyOptions, usePartyOption } from "@/lib/party-options";
import { applyLotSelection, catalogPrice, currentLotQuantities, LotAllocation } from "@/lib/lot-pricing";
import { canViewCost } from "@/lib/profit-estimate";
import { calculateSalesInvoiceLine, displayPrice, MASTER_PRICE_HINT, rateWithoutTax, savedLineTaxRate } from "@/lib/sales-invoice-calculations";
import CashAccountNotice from "@/components/sales/CashAccountNotice";
import AnchoredDropdown from "@/components/ui/AnchoredDropdown";
import BulkImportModal from "@/components/common/BulkImportModal";
import { SALES_INVOICE_IMPORT } from "@/lib/bulk-import";
import { purchaseBusinessDate } from "@/lib/purchase-dates";
import SearchAutocomplete from "@/components/ui/SearchAutocomplete";
import { dedupeById, matchesSearch, NO_MATCH_TEXT } from "@/lib/search";
import LoadErrorNotice from "@/components/ui/LoadErrorNotice";
import { loadFailed, trackLoad } from "@/lib/load-sources";
import { useSubmissionKey } from "@/lib/hooks/useSubmissionKey";
import { invoiceOutstanding, invoicePaymentParty } from "@/lib/invoice-payment";

/** Party type shown on a saved invoice, e.g. "WHITE LABEL". */
const invoicePartyLabel = (order: any) => {
  const type = order?.partyType || (order?.customerId ? "CUSTOMER" : order?.dealerId ? "DEALER" : order?.franchiseId ? "FRANCHISE" : "CUSTOMER");
  return PARTY_OPTION_LABEL[optionOfParty(type, type === "FRANCHISE" ? order?.buyerFranchise : order?.customer)].toUpperCase();
};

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
  { label: "None",              short: "None",  code: "NONE" },
  { label: "Bags (Bag)",       short: "Bag",   code: "BAG" },
  { label: "Bottles (Btl)",    short: "Btl",   code: "BTL" },
  { label: "Box (Box)",        short: "Box",   code: "BOX" },
  { label: "Bundles (Bdl)",    short: "Bdl",   code: "BDL" },
  { label: "Carats (Ct)",      short: "Ct",    code: "CT" },
  { label: "Cms",              short: "Cms",   code: "CMS" },
  { label: "Dozens (Dzn)",     short: "Dzn",   code: "DZN" },
  { label: "Grams (Grm)",      short: "Grm",   code: "GRM" },
  { label: "Kilograms (Kgs)",  short: "Kgs",   code: "KGS" },
  { label: "Liters (Ltr)",     short: "Ltr",   code: "LTR" },
  { label: "Meters (Mtr)",     short: "Mtr",   code: "MTR" },
  { label: "Numbers (Nos)",    short: "Nos",   code: "NOS" },
  { label: "Packs (Pkt)",      short: "Pkt",   code: "PKT" },
  { label: "Pieces (Pcs)",     short: "Pcs",   code: "PCS" },
  { label: "Rolls",            short: "Roll",  code: "ROLL" },
  { label: "Square Feet (Sqf)",short: "Sqf",   code: "SQF" },
  { label: "Tons (Tne)",       short: "Tne",   code: "TNE" },
  { label: "Units (Unt)",      short: "Unt",   code: "UNT" },
];

// Same pattern as pos/page.tsx's formatPackSize — displays a SKU's pack/
// weight variant (e.g. "450G") as a label distinguishing it from other
// variants of the same product name. Never used as the stocking unit.
const PACK_UNIT_LABEL: Record<string, string> = { KG: "kg", G: "g", L: "L", ML: "ml", PCS: "pcs", PC: "pc" };
const formatPackSize = (p?: { qty: number; unit: string } | null) =>
  p ? `${p.qty % 1 === 0 ? p.qty : p.qty.toFixed(2)}${PACK_UNIT_LABEL[p.unit] || p.unit.toLowerCase()}` : null;

const STATUS_STYLES: Record<string, { label: string; color: string; bg: string; border: string }> = {
  DRAFT:    { label: "Draft",    color: "text-slate-600 dark:text-slate-400",   bg: "bg-slate-50 dark:bg-white/5",   border: "border-slate-200 dark:border-white/10" },
  SENT:     { label: "Sent",     color: "text-orange-600 dark:text-orange-400", bg: "bg-orange-50 dark:bg-orange-500/10", border: "border-orange-200 dark:border-orange-500/20" },
  PAID:     { label: "Paid",     color: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-500/10", border: "border-emerald-200 dark:border-emerald-500/20" },
  PARTIAL:  { label: "Partially Paid", color: "text-amber-600 dark:text-amber-400",   bg: "bg-amber-50 dark:bg-amber-500/10",   border: "border-amber-200 dark:border-amber-500/20" },
  OVERDUE:  { label: "Overdue",  color: "text-rose-600 dark:text-rose-400",    bg: "bg-rose-50 dark:bg-rose-500/10",    border: "border-rose-200 dark:border-rose-500/20" },
  CANCELLED:{ label: "Cancelled",color: "text-slate-400 dark:text-slate-500",   bg: "bg-slate-100 dark:bg-white/5",  border: "border-slate-200 dark:border-white/10" },
  UNPAID:   { label: "Unpaid",   color: "text-rose-600 dark:text-rose-400",    bg: "bg-rose-50 dark:bg-rose-500/10",    border: "border-rose-200 dark:border-rose-500/20" },
};

// List status filters. Each maps to the payment status derived by
// invoiceFigures() — invoice lifecycle states (Sent / Pending) aren't mixed in.
const STATUS_FILTERS = [
  { value: "ALL",     label: "All" },
  { value: "UNPAID",  label: "Unpaid" },
  { value: "PARTIAL", label: "Partially Paid" },
  { value: "PAID",    label: "Paid" },
  { value: "DRAFT",   label: "Draft" },
] as const;
const STATUS_FILTER_KEY = "salesInvoices.statusFilter";

// Paid / balance / status of one invoice row, derived from its actual
// payments (the API merges multi-invoice receipt allocations into
// `payments`). The stored Invoice.status isn't reliable for display — it can
// be PENDING / UNPAID / SENT for the same "nothing paid yet" state, and the
// old table/export used it (or missing fields) directly. Used by the table,
// the summary strip, the status filter and the Excel export so they agree.
function invoiceFigures(inv: any): { total: number; paid: number; balance: number; status: "PAID" | "PARTIAL" | "UNPAID" | "DRAFT" | "CANCELLED" } {
  const total = Number(inv.finalAmount ?? inv.order?.totalAmount ?? 0) || 0;
  if (inv.status === "DRAFT") return { total, paid: 0, balance: 0, status: "DRAFT" };
  if (inv.status === "CANCELLED" || inv.order?.status === "CANCELLED") return { total, paid: 0, balance: 0, status: "CANCELLED" };
  const payments: any[] = Array.isArray(inv.payments) ? inv.payments : [];
  const paid = payments.length
    ? payments.filter(p => !p.isCancelled && (p.status === "PAID" || p.status === "SUCCESS")).reduce((s, p) => s + (Number(p.paidAmount) || 0), 0)
    : (inv.status === "PAID" ? total : 0); // no payment rows loaded: trust a PAID flag
  const balance = Math.max(0, Math.round((total - paid) * 100) / 100);
  const status = balance <= 0.01 ? "PAID" : paid > 0.01 ? "PARTIAL" : "UNPAID";
  return { total, paid: Math.min(paid, total), balance, status };
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface LineItem {
  id: string;
  productId: string;
  sku?: string;
  itemSearch: string;
  qty: number;
  unit: string;
  rate: number;
  discountPct: number;
  taxPct: number;
  taxLabel?: string;
  baseUnit?: any;
  conversions?: any[];
  availableStock?: number;
  basePrice: number;
  batchNumber?: string;
  // Sellable lots from /api/sales/invoices/batch-options for the seller scope
  // recorded in batchScope; batchTracked = the item's stock is held in lots,
  // so a valid batch must be picked before the invoice can be posted.
  batches?: any[];
  batchTracked?: boolean;
  batchScope?: string;
  batchesLoading?: boolean;
  // Pack/weight variant (e.g. "450G" parsed off the SKU) — display-only
  // metadata distinguishing which SKU variant this is (APPAM 450G vs
  // APPAM 900G). Never the transaction/stocking unit — `unit` above is.
  packSize?: { qty: number; unit: string } | null;
  // Finished-goods lot this line sells from (Set Price): priced by the lot
  // and deducted from exactly that lot. Null = standard batch/FIFO line.
  lotId?: string | null;
  lotNumber?: string | null;
  lotAllocations?: LotAllocation[];
}

// Line quantity in the item's stock (base) unit, via its unit conversions.
function lineBaseQty(item: LineItem): number {
  const qty = Number(item.qty || 0);
  const u = String(item.unit || "").toUpperCase();
  const conv = item.conversions?.find((c: any) =>
    c.unitId === item.unit ||
    c.unit?.code === item.unit ||
    c.unit?.name?.toUpperCase() === u ||
    c.unit?.shortName?.toUpperCase() === u
  );
  return conv && conv.multiplier ? qty * Number(conv.multiplier) : qty;
}

const INVALID_BATCH_MSG = "Invalid batch number. Please select an available batch from inventory for the selected product.";

function makeItem(): LineItem {
  return {
    id: Math.random().toString(36).slice(2),
    productId: "",
    itemSearch: "",
    qty: 1,
    unit: "NONE",
    rate: 0,
    basePrice: 0,
    discountPct: 0,
    taxPct: 0,
    taxLabel: "NONE",
    batchNumber: "",
    batches: [],
  };
}

function computeRow(item: LineItem) {
  return calculateSalesInvoiceLine(item);
}

// ── MiniCalendar ──────────────────────────────────────────────────────────────
const MONTH_NAMES = ["January","February","March","April","May","June",
  "July","August","September","October","November","December"];
const DAY_NAMES = ["Su","Mo","Tu","We","Th","Fr","Sa"];

function MiniCalendar({ value, onChange, onClose, min, max }: {
  value: string;
  /** First and last day that can be picked (yyyy-mm-dd). */
  min?: string;
  max?: string;
  onChange: (v: string) => void;
  onClose: () => void;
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
  const isSelected = (d: number) => selected.getFullYear() === viewYear && selected.getMonth() === viewMonth && selected.getDate() === d;
  const isoOf = (d: number) => `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const isBlocked = (d: number) => (!!min && isoOf(d) < min) || (!!max && isoOf(d) > max);
  const isToday = (d: number) => today.getFullYear() === viewYear && today.getMonth() === viewMonth && today.getDate() === d;

  return (
    <div className="bg-white dark:bg-card rounded-xl shadow-2xl border border-gray-200 dark:border-white/10 p-3 w-64 select-none animate-in fade-in duration-150">
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <button onClick={prevMonth} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-500 dark:text-slate-400">
          <ChevronDown size={14} className="rotate-90" />
        </button>
        <span className="text-sm font-semibold text-gray-800 dark:text-white">{MONTH_NAMES[viewMonth]} {viewYear}</span>
        <button onClick={nextMonth} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 text-gray-500 dark:text-slate-400">
          <ChevronDown size={14} className="-rotate-90" />
        </button>
      </div>
      {/* Day headers */}
      <div className="grid grid-cols-7 mb-1">
        {DAY_NAMES.map(d => (
          <div key={d} className="text-center text-[10px] font-semibold text-gray-400 dark:text-slate-500 py-0.5">{d}</div>
        ))}
      </div>
      {/* Day grid */}
      <div className="grid grid-cols-7 gap-y-0.5">
        {cells.map((d, i) => d === null ? (
          <div key={i} />
        ) : (
          <button
            key={i}
            disabled={isBlocked(d)}
            onClick={() => {
              onChange(isoOf(d));
              onClose();
            }}
            className={clsx(
              "w-full aspect-square flex items-center justify-center text-xs rounded-lg font-medium transition-colors disabled:opacity-30 disabled:pointer-events-none",
              isSelected(d) && "bg-[#f58220] text-white",
              !isSelected(d) && isToday(d) && "bg-orange-100 dark:bg-orange-500/20 text-[#f58220]",
              !isSelected(d) && !isToday(d) && "text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-white/5"
            )}
          >{d}</button>
        ))}
      </div>
      {/* Footer */}
      <div className="mt-2 flex justify-between items-center border-t border-gray-100 dark:border-white/5 pt-2">
        <button
          onClick={() => {
            const t = new Date();
            const iso = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
            onChange(iso);
            onClose();
          }}
          className="text-[11px] font-semibold text-[#f58220] hover:text-[#e8740e]"
        >Today</button>
        <button onClick={onClose} className="text-[11px] text-gray-400 dark:text-slate-500 hover:text-gray-600 dark:hover:text-slate-300">Close</button>
      </div>
    </div>
  );
}

export function getPartyDisplayName(order: any, invoice?: any): string {
  if (!order && !invoice) return "Walk-In Customer";
  const o = order || invoice?.order || {};
  
  if (o.customerName && typeof o.customerName === "string" && o.customerName.trim() && o.customerName !== "Unknown") {
    return o.customerName.trim();
  }
  if (invoice?.customerName && typeof invoice.customerName === "string" && invoice.customerName.trim() && invoice.customerName !== "Unknown") {
    return invoice.customerName.trim();
  }
  if (o.dealer?.name && typeof o.dealer.name === "string" && o.dealer.name.trim()) {
    return o.dealer.name.trim();
  }
  if (o.buyerFranchise?.name && typeof o.buyerFranchise.name === "string" && o.buyerFranchise.name.trim()) {
    return o.buyerFranchise.name.trim();
  }
  if (o.partyType === "FRANCHISE" && o.franchise?.name && typeof o.franchise.name === "string" && o.franchise.name.trim()) {
    return o.franchise.name.trim();
  }
  if (o.customer?.name && typeof o.customer.name === "string" && o.customer.name.trim()) {
    return o.customer.name.trim();
  }
  return "Walk-In Customer";
}

// ── Main Page Component ───────────────────────────────────────────────────────

export default function SalesInvoicesClient({ initialView = "list" }: { initialView?: "list" | "create" }) {
  const { showToast } = useToast();
  const router = useRouter();
  const { user } = useAuth();
  const [listView, setListView] = useInvoiceListView(user?.id);
  const isFranchiseUser = user?.role?.toUpperCase() === "FRANCHISE_ADMIN" || user?.role?.toUpperCase() === "FRANCHISE_STAFF" || Boolean(user?.franchiseId);
  // The server saves a branch bill with today's date.
  const canBackdate = user?.role?.toUpperCase() === "SUPER_ADMIN";

  const [franchises, setFranchises] = useState<any[]>([]);
  const [dealers, setDealers] = useState<any[]>([]);
  const [selectedFranchiseId, setSelectedFranchiseId] = useState<string>(user?.franchiseId || "");
  // Whose invoices HQ sees in the list: "hq", "all" or a branch id. Separate
  // from selectedFranchiseId, the seller of the invoice being made.
  const [listBranch, setListBranch] = useState("hq");
  const [partyType, setPartyType] = useState<"CUSTOMER" | "DEALER" | "FRANCHISE">("CUSTOMER");
  const [sourceOrderType, setSourceOrderType] = useState<"FRANCHISE" | "DEALER" | "CUSTOMER" | null>(null);

  // shared
  const [view, setView] = useState<"list" | "create">(initialView);
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [viewInvoice, setViewInvoice] = useState<any>(null); // Tax Invoice deep-link view
  const searchParams = useSearchParams();
  const [invoices, setInvoices] = useState<any[]>([]);
  const [printingInvoice, setPrintingInvoice] = useState<any>(null);
  const [companyProfile, setCompanyProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  // Keep the selected status filter across page reloads (per tab).
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STATUS_FILTER_KEY);
      if (saved && STATUS_FILTERS.some(f => f.value === saved)) setStatusFilter(saved);
    } catch {}
  }, []);
  useEffect(() => {
    try { sessionStorage.setItem(STATUS_FILTER_KEY, statusFilter); } catch {}
  }, [statusFilter]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  // list date filters
  const now = new Date();
  const toLocalDateString = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };
  const firstOfMonth = toLocalDateString(new Date(now.getFullYear(), now.getMonth(), 1));
  const lastOfMonth  = toLocalDateString(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const [dateFrom, setDateFrom] = useState(firstOfMonth);
  const [dateTo,   setDateTo]   = useState(lastOfMonth);
  const [showFromCal, setShowFromCal] = useState(false);
  const [showToCal,   setShowToCal]   = useState(false);
  const fromCalRef = useRef<HTMLDivElement>(null);
  const toCalRef   = useRef<HTMLDivElement>(null);

  // create form
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
  // The party type shown and priced: adds Upcountry Franchise / White Label to partyType.
  const [partyOption, setPickedOption] = usePartyOption(partyType, selectedCustomer, partyType === "FRANCHISE" ? franchises : customers);
  const [customerPhone, setCustomerPhone] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(purchaseBusinessDate());
  const [stateOfSupply, setStateOfSupply] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [items, setItems] = useState<LineItem[]>([makeItem(), makeItem()]);
  const [priceMode, setPriceMode] = useState<"without_tax" | "with_tax">("without_tax");
  const [showPriceDrop, setShowPriceDrop] = useState(false);
  const [openItemDrop, setOpenItemDrop] = useState<string | null>(null);
  // The table cell the open item / unit list is attached to.
  const [itemDropAnchor, setItemDropAnchor] = useState<HTMLElement | null>(null);
  const openItemDropdownFor = (itemId: string, target: Element) => {
    setOpenItemDrop(itemId);
    setItemDropAnchor(target.closest("td"));
  };
  const [openUnitDrop, setOpenUnitDrop] = useState<string | null>(null);
  const [unitDropAnchor, setUnitDropAnchor] = useState<HTMLElement | null>(null);
  const [termsText, setTermsText] = useState("");
  const [showTerms, setShowTerms] = useState(false);
  const [description, setDescription] = useState("");
  const [showDesc, setShowDesc] = useState(false);
  const [roundOffEnabled, setRoundOffEnabled] = useState(true);
  const [paymentType, setPaymentType] = useState<"CASH" | "CREDIT">("CASH");
  // Cash received with a new invoice; null follows the grand total until it is typed.
  const [receivedInput, setReceivedInput] = useState<string | null>(null);
  const [showShareDrop, setShowShareDrop] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false); // blocks a second click before React re-renders
  const submission = useSubmissionKey();
  const [failedLoads, setFailedLoads] = useState<string[]>([]);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [deliveryCharge, setDeliveryCharge] = useState<number>(0);
  const [sourceFranchiseOrderId, setSourceFranchiseOrderId] = useState<string | null>(null);
  const [sourceDeliveryChallanId, setSourceDeliveryChallanId] = useState<string | null>(null);

  // Action Menu State
  const [openActionMenu, setOpenActionMenu] = useState<string | null>(null);
  const [actionMenuRect, setActionMenuRect] = useState<{ top: number; right: number; openUpward: boolean } | null>(null);
  const actionMenuRef = useRef<HTMLDivElement>(null);

  // Receive Payment Modal State
  const [paymentModalInv, setPaymentModalInv] = useState<any | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<string>("CASH");
  const [paymentAccountId, setPaymentAccountId] = useState<string>("");
  const [paymentDate, setPaymentDate] = useState<string>("");
  const [paymentNote, setPaymentNote] = useState<string>("");
  const [accounts, setAccounts] = useState<any[]>([]);
  const [submittingPayment, setSubmittingPayment] = useState(false);

  // Cancel Confirmation Modal State
  const [cancellingInv, setCancellingInv] = useState<any | null>(null);
  const [submittingCancel, setSubmittingCancel] = useState(false);

  // Add Party inline form
  const [showAddParty, setShowAddParty] = useState(false);
  const [newParty, setNewParty] = useState({ name: "", phone: "", email: "", gstin: "", gstType: "Unregistered/Consumer", state: "", city: "", pincode: "", billingAddress: "", shippingAddress: "", openingBalance: "", creditLimit: "" });

  // Add Item inline form
  const [showAddItem, setShowAddItem] = useState(false);
  const [addingItemIdx, setAddingItemIdx] = useState<number | null>(null);

  // Custom calendar
  const [showCalendar, setShowCalendar] = useState(false);
  const calendarRef = useRef<HTMLDivElement>(null);

  const shareDropRef    = useRef<HTMLDivElement>(null);
  const priceDropRef    = useRef<HTMLDivElement>(null);

  // Deep-link handling (?id=...) & Query param view handling & (?franchiseOrderId=...)
  useEffect(() => {
    const action = searchParams.get("action");
    const viewParam = searchParams.get("view");
    const franchiseOrderId = searchParams.get("franchiseOrderId") || (searchParams.get("source") === "FRANCHISE" ? (searchParams.get("orderId") || searchParams.get("sourceOrderId")) : searchParams.get("sourceOrderId"));
    const dealerOrderId = searchParams.get("dealerOrderId") || (searchParams.get("source") === "DEALER" ? (searchParams.get("orderId") || searchParams.get("sourceOrderId")) : null);
    const dealerId = searchParams.get("dealerId") || (searchParams.get("partyType") === "DEALER" ? searchParams.get("partyId") : null);
    const customerId = searchParams.get("customerId") || (searchParams.get("partyType") === "CUSTOMER" ? searchParams.get("partyId") : null);
    const deliveryChallanId = searchParams.get("sourceDeliveryChallanId") || searchParams.get("challanId");
    const sourceParam = searchParams.get("source")?.toUpperCase() || searchParams.get("partyType")?.toUpperCase();

    if (action === "new" || action === "create" || viewParam === "create" || initialView === "create" || franchiseOrderId || dealerOrderId || dealerId || customerId || deliveryChallanId) {
      setView("create");
    }

    if (franchiseOrderId || sourceParam === "FRANCHISE") {
      setPartyType("FRANCHISE");
      setSourceOrderType("FRANCHISE");
    } else if (dealerOrderId || dealerId || sourceParam === "DEALER") {
      setPartyType("DEALER");
      setSourceOrderType("DEALER");
    } else if (sourceParam === "CUSTOMER" || customerId) {
      setPartyType("CUSTOMER");
      setSourceOrderType("CUSTOMER");
    }

    if (franchiseOrderId) {
      setSourceFranchiseOrderId(franchiseOrderId);
      setPartyType("FRANCHISE");
      setSourceOrderType("FRANCHISE");
      Promise.all([
        api.get(`/api/franchise-orders/${franchiseOrderId}`),
        productsFullApi.getAll({ stockSource: "HQ", includeAll: true }).catch(() => ({ data: [] })),
        franchiseApi.getAll().catch(() => ({ data: [] })),
      ])
        .then(([foRes, prodRes, franRes]) => {
          const order = foRes.data;
          if (!order) return;

          const hqProducts = Array.isArray(prodRes?.data?.data)
            ? prodRes.data.data
            : Array.isArray(prodRes?.data)
            ? prodRes.data
            : [];

          const fList = (franRes?.data as any)?.franchises || franRes?.data || [];
          const fr = order.franchise || (Array.isArray(fList) ? fList.find((f: any) => f.id === order.franchiseId) : null) || {};

          // Franchise Order deep-link buyer identity set to selectedCustomer

          // Auto-fetch Customer/Franchise details with actual Franchise name (e.g. gym)
          const resolvedFrName = fr.name || (order.franchiseName && order.franchiseName !== "Unknown" ? order.franchiseName : "") || (order.franchiseId ? (Array.isArray(fList) ? fList.find((f: any) => f.id === order.franchiseId)?.name : "") : "") || "Franchise";
          const partyObj = {
            id: fr.id || order.franchiseId,
            name: resolvedFrName,
            contact: fr.contactNum || "",
            phone: fr.contactNum || "",
            state: placeOfSupplyOf(fr),
            gstin: fr.gstNumber || "",
            gstNumber: fr.gstNumber || "",
            isFranchise: true,
            partyType: "FRANCHISE",
            raw: fr,
          };
          setSelectedCustomer(partyObj);
          setCustomerSearch(partyObj.name);
          setCustomerPhone(partyObj.phone);
          setStateOfSupply(partyObj.state);

          // Order reference in notes / description
          if (order.orderNumber) {
            setDescription(`Franchise Order Ref: ${order.orderNumber}`);
            setShowDesc(true);
          }

          // Default delivery charge from order if any
          if (order.deliveryCharges !== undefined) {
            setDeliveryCharge(order.deliveryCharges);
          }

          if (order.hasInvoice) {
            showToast(`An invoice (${order.invoiceNum || "INV"}) has already been generated for order ${order.orderNumber}.`, "info");
          }

          // Auto-populate ordered products with real HQ stock
          if (Array.isArray(order.items) && order.items.length > 0) {
            const mappedItems: LineItem[] = order.items.map((it: any) => {
              const itProduct = it.product || {};
              const matchedHq =
                hqProducts.find(
                  (p: any) =>
                    p.id === it.productId ||
                    (p.sku && itProduct.sku && p.sku.trim().toUpperCase() === itProduct.sku.trim().toUpperCase())
                ) || itProduct;

              const taxPct = matchedHq.taxPercent ?? matchedHq.gstRate ?? itProduct.taxPercent ?? 5;
              const unitPrice = Number(it.unitPrice ?? matchedHq.basePrice ?? itProduct.basePrice ?? 0);
              const availableStock =
                matchedHq.currentStock !== undefined
                  ? matchedHq.currentStock
                  : (matchedHq.stock || 0);

              return {
                id: it.id || Math.random().toString(36).slice(2),
                productId: it.productId,
                itemSearch: matchedHq.name || itProduct.name || "Product",
                qty: Number(it.quantity) || 1,
                unit: matchedHq.unit?.code || matchedHq.unit || itProduct.unit?.code || itProduct.unit || "NONE",
                baseUnit: matchedHq.baseUnit || itProduct.baseUnit || matchedHq.unit || itProduct.unit,
                conversions: matchedHq.conversions || itProduct.conversions || [],
                rate: unitPrice,
                basePrice: unitPrice,
                discountPct: 0,
                taxPct: taxPct,
                taxLabel: GST_OPTIONS.find((o) => o.value === taxPct)?.label || (taxPct > 0 ? `GST@${taxPct}%` : "NONE"),
                availableStock: availableStock,
                batchNumber: "",
                batches: [],
              };
            });
            setItems(mappedItems);
          }
        })
        .catch((err) => {
          console.error("Failed to load franchise order for invoice:", err);
          showToast("Failed to load franchise order details", "error");
        });
    } else if (dealerId) {
      setPartyType("DEALER");
      setSourceOrderType("DEALER");
      dealersApi.getAll().then((res: any) => {
        const dList = res.data?.dealers || res.data || [];
        const dl = Array.isArray(dList) ? dList.find((d: any) => d.id === dealerId) : null;
        if (dl) {
          const partyObj = {
            id: dl.id,
            name: dl.name,
            contact: dl.phone || "",
            phone: dl.phone || "",
            state: placeOfSupplyOf(dl),
            gstin: dl.gstNumber || "",
            gstNumber: dl.gstNumber || "",
            isDealer: true,
            partyType: "DEALER",
            raw: dl,
          };
          setSelectedCustomer(partyObj);
          setCustomerSearch(partyObj.name);
          setCustomerPhone(partyObj.phone);
          setStateOfSupply(partyObj.state);
        }
      }).catch(() => {});
    } else if (customerId) {
      setPartyType("CUSTOMER");
      setSourceOrderType("CUSTOMER");
      customersApi.getById(customerId).then((res: any) => {
        const cust = res.data?.customer || res.data;
        if (cust) {
          const partyObj = {
            id: cust.id,
            name: cust.name,
            contact: cust.contact || cust.phone || "",
            phone: cust.phone || cust.contact || "",
            state: placeOfSupplyOf(cust),
            gstin: cust.gstNumber || cust.gstin || "",
            gstNumber: cust.gstNumber || cust.gstin || "",
            partyType: "CUSTOMER",
            raw: cust,
          };
          setSelectedCustomer(partyObj);
          setCustomerSearch(partyObj.name);
          setCustomerPhone(partyObj.phone);
          setStateOfSupply(partyObj.state);
        }
      }).catch(() => {});
    }

    if (deliveryChallanId) {
      setSourceDeliveryChallanId(deliveryChallanId);

      // Check session storage first for immediate data
      let cachedPayload: any = null;
      try {
        const cachedStr = sessionStorage.getItem(`convert_dc_to_sale_${deliveryChallanId}`);
        if (cachedStr) cachedPayload = JSON.parse(cachedStr);
      } catch (e) {}

      if (cachedPayload && Array.isArray(cachedPayload.items) && cachedPayload.items.length > 0) {
        setPartyType(cachedPayload.partyType || "CUSTOMER");
        setSourceOrderType(cachedPayload.partyType || "CUSTOMER");
        setCustomerSearch(cachedPayload.partyName || "");
        setCustomerPhone(cachedPayload.partyPhone || "");
        if (cachedPayload.stateOfSupply) setStateOfSupply(cachedPayload.stateOfSupply);
        if (cachedPayload.sourceFranchiseId) setSelectedFranchiseId(cachedPayload.sourceFranchiseId);
        setSelectedCustomer({
          id: cachedPayload.partyId,
          name: cachedPayload.partyName,
          phone: cachedPayload.partyPhone,
          state: cachedPayload.stateOfSupply,
          partyType: cachedPayload.partyType
        });
        setDescription(`Delivery Challan Ref: #${cachedPayload.challanNumber}`);
        setShowDesc(true);

        const loadedItems: LineItem[] = cachedPayload.items.map((it: any) => {
          const matchedProd = products.find((p: any) => p.id === it.productId || (p.sku && p.sku === it.productId) || (it.sku && p.sku === it.sku));
          const validBatches = Array.isArray(matchedProd?.batches)
            ? matchedProd.batches.filter((b: any) => (b.quantity || b.currentStock || 0) > 0)
            : [];
          return {
            ...makeItem(),
            productId: it.productId || "",
            itemSearch: it.productName || it.itemSearch || "Product",
            qty: Number(it.qty || 1),
            unit: it.unit || matchedProd?.unit?.code || matchedProd?.unit || "NONE",
            rate: Number(it.rate || 0),
            basePrice: Number(it.rate || 0),
            discountPct: Number(it.discountPct || 0),
            taxPct: Number(it.taxPct || 0),
            taxLabel: GST_OPTIONS.find(o => o.value === Number(it.taxPct))?.label || "NONE",
            batchNumber: it.batchNumber || (validBatches.length > 0 ? validBatches[0].batchCode : ""),
            sku: it.sku || matchedProd?.sku || "",
            baseUnit: matchedProd?.baseUnit || matchedProd?.unit,
            conversions: matchedProd?.conversions || [],
            packSize: matchedProd?.packSize || null,
            availableStock: matchedProd?.currentStock !== undefined ? matchedProd.currentStock : (matchedProd?.stock || 0),
            batches: validBatches,
          };
        });
        setItems(loadedItems);
      }

      // Authoritative challan details from API
      salesApi.getDeliveryChallanById(deliveryChallanId)
        .then((res: any) => {
          const challan = res.data;
          if (!challan) return;

          if (challan.status === "CONVERTED") {
            showToast(`Challan #${challan.challanNumber || challan.challanNo} has already been converted to a sale.`, "info");
            if (challan.convertedInvoiceId) {
              router.push(`/sales/invoices?id=${challan.convertedInvoiceId}`);
            }
            return;
          }

          // If not loaded from cache, compute net sold items (items where sold > 0)
          if (!cachedPayload || !Array.isArray(cachedPayload.items) || cachedPayload.items.length === 0) {
            const pType = challan.dealerId ? "DEALER" : challan.franchiseId ? "FRANCHISE" : "CUSTOMER";
            setPartyType(pType);
            setSourceOrderType(pType);
            const pName = challan.customerName || challan.customer?.name || challan.dealer?.name || challan.franchiseName || "Customer";
            const pPhone = challan.customerPhone || challan.customer?.phone || challan.dealer?.phone || "";
            setCustomerSearch(pName);
            setCustomerPhone(pPhone);
            setStateOfSupply(challan.stateOfSupply || placeOfSupplyOf(challan.customer || challan.dealer));
          if (challan.sourceFranchiseId) setSelectedFranchiseId(challan.sourceFranchiseId);
            setSelectedCustomer({
              id: challan.customerId || challan.dealerId || challan.franchiseId,
              name: pName,
              phone: pPhone,
              state: challan.stateOfSupply,
              partyType: pType
            });
            setDescription(`Delivery Challan Ref: #${challan.challanNumber || challan.challanNo}`);
            setShowDesc(true);

            // Compute sold quantities: dispatched - returns
            const netItems: LineItem[] = [];
            for (const it of (challan.items || [])) {
              let returnedQty = 0;
              for (const ret of (challan.returns || [])) {
                for (const ri of (ret.items || [])) {
                  if (ri.challanItemId === it.id) {
                    returnedQty += Number(ri.quantity || 0);
                  }
                }
              }
              const soldQty = Math.max(0, Number(it.quantity ?? it.qty ?? 0) - returnedQty);
              if (soldQty > 0) {
                const taxPct = Number(it.taxPercent ?? it.taxPct ?? 0);
                const rate = Number(it.rate ?? it.unitPrice ?? 0);
                const matchedProd = products.find((p: any) => p.id === it.productId || (p.sku && p.sku === it.productId) || (it.sku && p.sku === it.sku));
                const validBatches = Array.isArray(matchedProd?.batches)
                  ? matchedProd.batches.filter((b: any) => (b.quantity || b.currentStock || 0) > 0)
                  : [];
                netItems.push({
                  ...makeItem(),
                  productId: it.productId || "",
                  itemSearch: it.productName || it.description || "Product",
                  qty: soldQty,
                  unit: it.unit || matchedProd?.unit?.code || matchedProd?.unit || "NONE",
                  rate,
                  basePrice: rate,
                  discountPct: Number(it.discountPercent ?? it.discountPct ?? 0),
                  taxPct,
                  taxLabel: GST_OPTIONS.find(o => o.value === taxPct)?.label || "NONE",
                  batchNumber: it.batchNumber || (validBatches.length > 0 ? validBatches[0].batchCode : ""),
                  // The challan's lot travels into the invoice (lot traceability).
                  lotId: it.inventoryBatchId || null,
                  lotNumber: it.lotNumber || null,
                  sku: it.sku || matchedProd?.sku || "",
                  baseUnit: matchedProd?.baseUnit || matchedProd?.unit,
                  conversions: matchedProd?.conversions || [],
                  packSize: matchedProd?.packSize || null,
                  availableStock: matchedProd?.currentStock !== undefined ? matchedProd.currentStock : (matchedProd?.stock || 0),
                  batches: validBatches,
                });
              }
            }
            if (netItems.length > 0) {
              setItems(netItems);
            }
          }
        })
        .catch(err => {
          console.error("Failed to load delivery challan for invoice:", err);
        });
    }

    const id = searchParams.get("id");
    if (!id) return;
    const loadDeepLinked = async () => {
      try {
        const res = await api.get(`/api/sales/invoices/${id}`);
        if (res.data) setViewInvoice(res.data);
      } catch {
        try {
          const allRes = await api.get("/api/sales/invoices");
          const found = (allRes.data || []).find((x: any) => x.id === id || x.orderId === id || x.order?.invoiceNum === id);
          if (found) setViewInvoice(found);
        } catch {
          showToast("Failed to load invoice details", "error");
        }
      }
    };
    loadDeepLinked();
  }, [searchParams, initialView, showToast]);

  const hqId = franchises.find((f: any) => f.isHQ)?.id || "";
  const listFranchiseId = isFranchiseUser ? user?.franchiseId : listBranch === "all" ? "" : listBranch === "hq" ? hqId : listBranch;
  const latestFetch = useRef(0);
  const fetchData = useCallback(async () => {
    const fetchNo = ++latestFetch.current;
    setLoading(true);
    try {
      const activeFranchise = isFranchiseUser ? user?.franchiseId : (selectedFranchiseId || undefined);
      const failed: string[] = [];
      const [invRes, custRes, prodRes, franRes, dealRes, draftRes] = await Promise.allSettled([
        trackLoad(failed, "Invoices", api.get(`/api/sales/invoices?startDate=${dateFrom}&endDate=${dateTo}${listFranchiseId ? `&franchiseId=${listFranchiseId}` : ""}`)),
        customersApi.getAll(activeFranchise ? { franchiseId: activeFranchise, includeAll: true } : undefined),
        productsFullApi.getAll(activeFranchise ? { franchiseId: activeFranchise, includeAll: true } : { stockSource: "HQ", includeAll: true }),
        franchiseApi.getAll(),
        dealersApi.getAll().catch(() => ({ data: [] })),
        trackLoad(failed, "Saved drafts", draftsApi.getDrafts("SALES_INVOICE")),
      ]);
      if (fetchNo !== latestFetch.current) return; // another branch or date was picked meanwhile
      if (custRes.status === "rejected") failed.push("Customers");
      if (prodRes.status === "rejected") failed.push("Products");
      setFailedLoads(failed);

      // After a failed refresh keep the invoices already on screen.
      if (invRes.status === "fulfilled" && !loadFailed(failed, "Invoices")) {
        // Saved drafts (Draft table, type SALES_INVOICE) are a separate
        // record from a real Order/Invoice — merged in here so the DRAFT
        // tab (already fully built to render them: "Not yet numbered",
        // click-to-resume via loadDraft, the Delete action below) has
        // something to show. `data` is kept on the row as-is so loadDraft
        // can read the exact saved form state back out of it. `invoiceView`
        // is the server's mapping of that saved draft into the posted-invoice
        // shape (order.orderItems, party, totals) that View / Print read.
        const draftRows = (draftRes.status === "fulfilled" ? draftRes.value.data || [] : []).map((d: any) => ({
          ...(d.invoiceView || {}),
          id: d.id,
          status: "DRAFT",
          createdAt: d.invoiceView?.createdAt || d.updatedAt || d.createdAt,
          finalAmount: Number(d.invoiceView?.finalAmount) || 0,
          data: d.data,
          customerName: d.invoiceView?.customerName || d.data?.selectedCustomer?.name || d.data?.customerSearch || "Draft Invoice",
        }));
        setInvoices([...draftRows, ...(invRes.value.data || [])]);
      }
      if (custRes.status === "fulfilled") {
        const cData = custRes.value.data?.customers || custRes.value.data || [];
        setCustomers(Array.isArray(cData) ? cData : []);
      }
      if (prodRes.status === "fulfilled") {
        const pData = prodRes.value.data?.data || prodRes.value.data || [];
        setProducts(Array.isArray(pData) ? pData : []);
      }
      if (franRes.status === "fulfilled") {
        const fData = (franRes.value.data as any)?.franchises || franRes.value.data || [];
        setFranchises(Array.isArray(fData) ? fData : []);
      }
      if (dealRes.status === "fulfilled") {
        const dData = (dealRes.value.data as any)?.dealers || dealRes.value.data || [];
        setDealers(Array.isArray(dData) ? dData : []);
      }
    } catch {
      if (fetchNo === latestFetch.current) showToast("Failed to load invoices", "error");
    } finally {
      if (fetchNo === latestFetch.current) setLoading(false);
    }
  }, [dateFrom, dateTo, showToast, isFranchiseUser, user?.franchiseId, selectedFranchiseId, listFranchiseId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    settingsApi.getCompanyProfile()
      .then(res => setCompanyProfile(res.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (paymentModalInv) {
      api.get("/api/accounts")
        .then(res => {
          const accs = Array.isArray(res.data) ? res.data : (res.data?.data || []);
          setAccounts(accs);
          if (accs.length > 0 && !paymentAccountId) {
            setPaymentAccountId(accs[0].id);
          }
        })
        .catch(() => {});
    }
  }, [paymentModalInv, paymentAccountId]);

  const handleConfirmReceivePayment = async () => {
    if (!paymentModalInv) return;
    const outstanding = invoiceOutstanding(paymentModalInv);
    if (paymentAmount <= 0 || paymentAmount > outstanding) {
      showToast(`Payment must be greater than zero and not exceed the outstanding balance of ₹${outstanding.toFixed(2)}`, "error");
      return;
    }
    const paymentParty = invoicePaymentParty(paymentModalInv);
    setSubmittingPayment(true);
    try {
      await api.post("/api/accounting/payments", {
        amount: paymentAmount,
        flow: "IN",
        sourceAccount: paymentAccountId || undefined,
        method: paymentMode,
        sourceModule: "POS",
        linkedDocType: "INVOICE",
        invoiceId: paymentModalInv.id,
        entityId: paymentParty.entityId,
        entityType: paymentParty.entityType,
        reference: paymentNote || undefined,
        createdAt: paymentDate ? new Date(paymentDate).toISOString() : undefined,
      });
      showToast("Payment recorded successfully", "success");
      setPaymentModalInv(null);
      await fetchData();
    } catch (err: any) {
      showToast(err.response?.data?.message || err.message || "Failed to record payment", "error");
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleConfirmCancelInvoice = async () => {
    if (!cancellingInv) return;
    setSubmittingCancel(true);
    try {
      await api.post(`/api/sales/invoices/${cancellingInv.id}/cancel`);
      showToast("Invoice cancelled successfully", "success");
      setCancellingInv(null);
      await fetchData();
    } catch (err: any) {
      showToast(err.response?.data?.message || err.message || "Failed to cancel invoice", "error");
    } finally {
      setSubmittingCancel(false);
    }
  };

  // Close action menu on outside click or Escape key
  useEffect(() => {
    if (!openActionMenu) return;

    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (actionMenuRef.current && actionMenuRef.current.contains(target as Node)) {
        return;
      }
      if (target.closest && target.closest(`[data-action-btn="${openActionMenu}"]`)) {
        return;
      }
      setOpenActionMenu(null);
      setActionMenuRect(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenActionMenu(null);
        setActionMenuRect(null);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openActionMenu]);

  // Close popups on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (shareDropRef.current && !shareDropRef.current.contains(e.target as Node))
        setShowShareDrop(false);
      if (priceDropRef.current && !priceDropRef.current.contains(e.target as Node))
        setShowPriceDrop(false);
      if (calendarRef.current && !calendarRef.current.contains(e.target as Node))
        setShowCalendar(false);
      if (fromCalRef.current && !fromCalRef.current.contains(e.target as Node))
        setShowFromCal(false);
      if (toCalRef.current && !toCalRef.current.contains(e.target as Node))
        setShowToCal(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // ── Computed totals ────────────────────────────────────────────────────────
  const withTax = priceMode === "with_tax";
  const rowData = items.map(item => ({ item, ...computeRow(item) }));
  const totalQty = items
    .filter(i => i.productId || i.itemSearch.trim())
    .reduce((s, i) => s + i.qty, 0);
  const totalDisc = rowData.reduce((s, r) => s + r.discAmt, 0);
  const totalTax = rowData.reduce((s, r) => s + r.taxAmt, 0);
  const itemsAmount = rowData.reduce((s, r) => s + r.amount, 0);
  const deliveryChargeNum = Number(deliveryCharge) || 0;
  const totalAmount = itemsAmount + deliveryChargeNum;
  const roundOff = roundOffEnabled ? (Math.round(totalAmount) - totalAmount) : 0;
  const finalTotal = totalAmount + roundOff;
  const payableTotal = Math.round(finalTotal * 100) / 100;
  // A franchise order's payments are kept on the order itself, not collected here.
  const collectsCash = paymentType === "CASH" && !sourceFranchiseOrderId;
  const receivedNow = !collectsCash ? 0 : receivedInput === null ? payableTotal : Math.round((Number(receivedInput) || 0) * 100) / 100;
  const receivedInvalid = receivedNow < 0 || receivedNow > payableTotal;

  // ── Handlers ──────────────────────────────────────────────────────────────
  const openCreate = () => {
    setDraftId(null);
    setDeliveryCharge(0);
    setSourceFranchiseOrderId(null);
    setSourceOrderType(null);
    setPartyType("CUSTOMER");
    setPickedOption("CUSTOMER");
    setSelectedCustomer(null);
    setCustomerSearch("");
    setCustomerPhone("");
    setInvoiceDate(purchaseBusinessDate());
    setStateOfSupply("");
    setInvoiceNumber("");
    setItems([makeItem(), makeItem()]);
    setPriceMode("without_tax");
    setTermsText("");
    setShowTerms(false);
    setDescription("");
    setShowDesc(false);
    setRoundOffEnabled(true);
    setPaymentType("CASH");
    setReceivedInput(null);
    setView("create");
  };

  const selectCustomer = (c: any) => {
    const isFr = partyType === "FRANCHISE" || c.isFranchise;
    const isDl = partyType === "DEALER" || c.isDealer;
    const resolvedType = isFr ? "FRANCHISE" : isDl ? "DEALER" : "CUSTOMER";
    const partyObj = {
      id: c.id,
      name: c.name || "",
      contact: c.contact || c.contactNum || c.phone || "",
      phone: c.phone || c.contact || c.contactNum || "",
      state: placeOfSupplyOf(c),
      gstin: c.gstin || c.gstNumber || "",
      gstNumber: c.gstin || c.gstNumber || "",
      isFranchise: isFr,
      isDealer: isDl,
      partyType: resolvedType,
      raw: c,
    };
    setSelectedCustomer(partyObj);
    setCustomerSearch(c.name || "");
    setCustomerPhone(partyObj.phone);
    setStateOfSupply(partyObj.state);
    if (isFr && c.id) setSelectedFranchiseId(c.id);
  };

  // Channel prices default to 0 (unconfigured, not "genuinely free") on
  // items that predate these fields — only a positive value counts as
  // configured, otherwise fall back to the generic base price. Mirrors
  // pos/page.tsx's getPrice().
  const getChannelPrice = (p: any, type: PartyOption) => {
    const marked = markedPrice(p, type);
    if (marked !== null) return marked;
    if (type === "DEALER" && p.dealerPrice > 0) return p.dealerPrice;
    if (type === "FRANCHISE" && p.franchisePrice > 0) return p.franchisePrice;
    if (p.customerPrice > 0) return p.customerPrice;
    return p.basePrice || p.price || 0;
  };

  // The Item Master's "Customer Retail Discount" (discountType/discountValue)
  // applies only to the Customer channel. This LineItem model only tracks a
  // percent (no separate flat-amount field), so a FLAT-configured discount
  // is converted to an equivalent percent of this line's resolved price.
  // This only auto-fills discountPct as a starting point — the operator can
  // still freely edit it via the existing manual discount input.
  const getAutoDiscountPct = (p: any, price: number, type: PartyOption) => {
    if (type !== "CUSTOMER" || price <= 0) return 0;
    const val = Number(p.discountValue) || 0;
    if (val <= 0) return 0;
    if (p.discountType === "FLAT") {
      return parseFloat((Math.min(val, price) / price * 100).toFixed(2));
    }
    return Math.min(100, val);
  };

  const selectProduct = (idx: number, p: any) => {
    const taxPct = p.gstRate ?? p.taxPercent ?? 0;
    // The party's price (Set Price: Customer / Dealer / Franchise).
    const resolvedRate = getChannelPrice(p, partyOption);

    setItems(prev => prev.map((it, i) =>
      i === idx ? {
        ...it,
        productId: p.id,
        itemSearch: p.name,
        rate: resolvedRate,
        basePrice: resolvedRate,
        discountPct: getAutoDiscountPct(p, resolvedRate, partyOption),
        unit: p.unit?.code || p.unit || "NONE",
        baseUnit: p.baseUnit || p.unit,
        conversions: p.conversions || [],
        packSize: p.packSize || null,
        availableStock: p.currentStock !== undefined ? p.currentStock : (p.stock || 0),
        taxPct,
        taxLabel: GST_OPTIONS.find(o => o.value === taxPct)?.label || "NONE",
        // Lots are loaded for the new product by the batch-options effect below.
        batchNumber: "",
        batches: [],
        batchTracked: undefined,
        batchScope: undefined,
        batchesLoading: false,
        lotId: null,
        lotNumber: null,
        lotAllocations: undefined,
      } : it
    ));
    setOpenItemDrop(null);
  };

  const updateItem = (idx: number, field: keyof LineItem, value: any) => {
    setItems(prev => prev.map((it, i) => i === idx ? { ...it, [field]: value, ...(['qty', 'unit', 'productId'].includes(field) ? { lotId: null, lotNumber: null, batchNumber: '', lotAllocations: undefined } : {}) } : it));
  };

  // ── Lot selection (finished-goods lots) ─────────────────────────────────────
  // Optional: split a product line into one line per finished-goods lot, all
  // at the line's (party) price, deducted from exactly that lot on save.
  const batchFranchiseId = isFranchiseUser ? user?.franchiseId : (selectedFranchiseId || undefined);
  // HQ is the seller of every franchise bill.
  const billSeller = viewInvoice ? viewInvoice.order?.franchiseId : isFranchiseUser ? user?.franchiseId : partyType === "FRANCHISE" ? "hq" : selectedFranchiseId;
  const sellerState = useSellerState(billSeller);
  const allocationScope = partyType === 'FRANCHISE' ? 'HQ' : batchFranchiseId || 'HQ';
  const previousAllocationScope = useRef(allocationScope);
  useEffect(() => {
    if (previousAllocationScope.current !== allocationScope) {
      setItems(previous => previous.map(line => ({ ...line, lotId: null, lotNumber: null, batchNumber: '', lotAllocations: undefined })));
      previousAllocationScope.current = allocationScope;
    }
  }, [allocationScope]);
  const applyInvoiceLots = (idx: number, allocations: LotAllocation[]) => {
    setItems(previous => {
      const base = previous[idx]; if (!base) return previous;
      const chosen = allocations.reduce((sum, allocation) => sum + allocation.quantity, 0);
      if (chosen > base.qty + 0.0001) return previous;
      return previous.map((line, i) => i === idx ? { ...base, lotAllocations: allocations, lotId: null, lotNumber: null, batchNumber: '' } : line);
    });
  };

  // Line items are priced at selection-time; if the party channel changes
  // after items are already picked, re-derive each line's rate against the
  // newly selected channel so the form never shows a stale Customer rate
  // while Dealer/Franchise is now active (or vice versa). Also keep stock and units synced.
  useEffect(() => {
    if (!products.length) return;
    setItems(prev => prev.map(it => {
      if (!it.productId) return it;
      const p = products.find((pr: any) => pr.id === it.productId || (it.sku && pr.sku && pr.sku === it.sku) || (it.productId && pr.sku && pr.sku === it.productId));
      if (!p) return it;
      const rate = getChannelPrice(p, partyOption);
      const stock = p.currentStock !== undefined ? p.currentStock : (p.stock || 0);
      const baseUnit = p.baseUnit || p.unit;
      const conversions = p.conversions || [];
      const packSize = p.packSize || null;

      // Lot lines follow the party price too (a lot never prices a line).
      const rateChanged = rate !== it.rate;
      const stockChanged = it.availableStock !== stock;
      const unitsMissing = !it.baseUnit || !it.conversions;

      if (!rateChanged && !stockChanged && !unitsMissing) return it;

      return {
        ...it,
        rate: rateChanged ? rate : it.rate,
        basePrice: rateChanged ? rate : it.basePrice,
        discountPct: rateChanged ? getAutoDiscountPct(p, rate, partyOption) : it.discountPct,
        availableStock: stock,
        baseUnit: it.baseUnit || baseUnit,
        conversions: it.conversions && it.conversions.length ? it.conversions : conversions,
        packSize: it.packSize || packSize,
      };
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partyOption, products]);

  const checkItemStockInsufficiency = useCallback((item: LineItem) => {
    if (!item.productId || item.qty <= 0) return null;

    const req = lineBaseQty(item);
    const available = Number(item.availableStock ?? 0);
    const baseName = item.baseUnit?.shortName || item.baseUnit?.name || item.unit || "Units";

    if (req > available) {
      return {
        id: item.id,
        name: item.itemSearch || "Product",
        required: req,
        available: Math.max(0, available),
        unit: baseName,
      };
    }
    return null;
  }, []);

  const insufficientItems = useMemo(() => {
    return items
      .map(it => checkItemStockInsufficiency(it))
      .filter((res): res is NonNullable<typeof res> => res !== null);
  }, [items, checkItemStockInsufficiency]);

  const hasInsufficientStock = insufficientItems.length > 0;

  const addRow = () => setItems(prev => [...prev, makeItem()]);

  const removeRow = (idx: number) => {
    if (items.length > 1) setItems(prev => prev.filter((_, i) => i !== idx));
  };

  // Returns the created invoice (posted save) or null if nothing was saved,
  // so Save & Print / Share / New can act only on a real, successful save.
  const handleSave = async (isDraft = false): Promise<any | null> => {
    // Locked from the first click: the stock lot check below already takes a moment.
    if (savingRef.current) return null;
    savingRef.current = true;
    setSaving(true);
    try {
      return await saveInvoice(isDraft);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const saveInvoice = async (isDraft: boolean): Promise<any | null> => {
    const effectivePartyType: "CUSTOMER" | "DEALER" | "FRANCHISE" =
      partyType || (sourceFranchiseOrderId ? "FRANCHISE" : selectedCustomer?.isFranchise ? "FRANCHISE" : selectedCustomer?.isDealer ? "DEALER" : "CUSTOMER");
    const partyLabel = effectivePartyType === "FRANCHISE" ? "franchise" : effectivePartyType === "DEALER" ? "dealer" : "customer";

    const hasAnyData = !!selectedCustomer || !!customerSearch.trim() || items.some(i => i.productId || i.itemSearch.trim());
    if (isDraft && !hasAnyData) {
      setView("list");
      return null;
    }
    if (!isDraft && !selectedCustomer && !customerSearch.trim()) {
      showToast(`Please select a ${partyLabel}`, "error");
      return null;
    }

    if (!isDraft && !knownState(stateOfSupply)) { showToast(PLACE_OF_SUPPLY_REQUIRED, "error"); return null; }

    const validItems = items.filter(i => (i.productId || i.itemSearch.trim()) && i.qty > 0 && i.rate > 0);
    if (!isDraft && validItems.length === 0) { showToast("Add at least one item with price", "error"); return null; }
    if (!isDraft && items.some(i => i.itemSearch.trim() && !i.productId)) { showToast("Please select a product for every filled invoice line", "error"); return null; }

    if (!isDraft && receivedInvalid) { showToast(`Received amount must be between ₹0 and the invoice total of ₹${payableTotal.toFixed(2)}`, "error"); return null; }

    // Confirm proposed quantities that the user intentionally leaves unallocated.
    let pendingAllocationConfirmed = false;
    const pendingCandidates = validItems.filter(i => i.productId && (i.lotAllocations?.reduce((sum, a) => sum + a.quantity, 0) ?? (i.lotId ? i.qty : 0)) < i.qty);
    let pendingChecks: boolean[] = [];
    if (!isDraft) {
      try {
        pendingChecks = await Promise.all(pendingCandidates.map(async i => {
          const result = await api.get('/api/sales/invoices/lot-suggestions', { params: { productId: i.productId, quantity: i.qty, unit: i.unit, franchiseId: partyType === 'FRANCHISE' ? undefined : batchFranchiseId } });
          const lots = result.data.lots || [];
          if (!lots.length) return false; // stock that is not kept in lots
          // The server takes a single lot by itself unless the user chose quantities.
          return lots.length > 1 || i.lotAllocations !== undefined || Number(lots[0].availableQty) < i.qty;
        }));
      } catch {
        showToast("Could not check stock lots. Please try again.", "error");
        return null;
      }
    }
    if (pendingChecks.some(Boolean)) {
      pendingAllocationConfirmed = window.confirm('Some invoice quantities have no selected stock lot. They will remain pending fulfilment and no stock will be deducted. Save this invoice?');
      if (!pendingAllocationConfirmed) return null;
    }
    let created: any = null;

    const itemsToSave = isDraft ? items.filter(i => i.productId || i.itemSearch.trim()) : validItems;

    try {
      const payload: any = {
        franchiseId: isFranchiseUser ? user?.franchiseId : (selectedFranchiseId || undefined),
        partyType: effectivePartyType,
        partyId: selectedCustomer?.id || undefined,
        dealerId: effectivePartyType === "DEALER" ? selectedCustomer?.id : undefined,
        customerId: effectivePartyType === "CUSTOMER" ? selectedCustomer?.id : undefined,
        customerName: selectedCustomer ? selectedCustomer.name : (customerSearch.trim() || undefined),
        customerPhone,
        invoiceNum: invoiceNumber.trim() || undefined,
        // Today is left out, so a draft finished on a later day gets that day's date.
        invoiceDate: canBackdate && invoiceDate !== purchaseBusinessDate() ? invoiceDate : undefined,
        stateOfSupply: stateOfSupply || undefined,
        paymentType,
        ...(collectsCash && !isDraft ? { receivedAmount: receivedNow, paymentMode: "CASH" } : {}),
        deliveryCharge: deliveryChargeNum,
        // The server derives the round-off amount itself from its own total.
        roundOffEnabled,
        sourceFranchiseOrderId: sourceFranchiseOrderId || undefined,
        sourceDeliveryChallanId: sourceDeliveryChallanId || undefined,
        isDraft,
        pendingAllocationConfirmed,
        items: itemsToSave.map(i => ({
          productId: i.productId || undefined,
          productName: i.itemSearch,
          quantity: i.qty || 0,
          unit: i.unit,
          price: i.rate || 0,
          taxPercent: i.taxPct,
          discountPct: i.discountPct || 0,
          batchNumber: i.batchNumber || undefined,
          inventoryBatchId: i.lotId || undefined,
          lotAllocations: i.lotAllocations?.map(a => ({ lotId: a.lotId, quantity: a.quantity })),
        })),
        termsConditions: showTerms ? (termsText || undefined) : undefined,
        notes: showDesc ? (description || undefined) : undefined,
      };

      if (isDraft) {
        const dRes: any = await draftsApi.saveDraft({
          id: draftId || undefined,
          type: "SALES_INVOICE",
          name: selectedCustomer?.name || customerSearch || "Draft Invoice",
          data: { ...payload, partyType: effectivePartyType, selectedCustomer, customerSearch, customerPhone, items, priceMode, ratesWithoutTax: true, showTerms, termsText, showDesc, description, roundOffEnabled, receivedInput, deliveryCharge: deliveryChargeNum }
        });
        if (dRes?.data?.id) setDraftId(dRes.data.id);
        showToast("Draft saved successfully", "success");
      } else {
        // The pending-stock answer can differ on a retry of the same invoice, so it is not part of the key.
        const idempotencyKey = submission.keyFor({ ...payload, pendingAllocationConfirmed: undefined });
        const cRes: any = await api.post("/api/sales/invoices", { ...payload, idempotencyKey });
        submission.done();
        created = cRes?.data || null;
        if (draftId) {
          await draftsApi.deleteDraft(draftId).catch(() => {});
        }
        showToast("Invoice created successfully", "success");
      }

      fetchData();
      if (sourceDeliveryChallanId) {
        try {
          sessionStorage.removeItem(`convert_dc_to_sale_${sourceDeliveryChallanId}`);
        } catch (e) {}
        router.push("/sales/delivery-challan");
      } else if (sourceFranchiseOrderId) {
        router.push("/franchise-orders");
      } else if (initialView === "create") {
        router.push("/sales/invoices");
      } else {
        setView("list");
      }
      return created || (isDraft ? { draft: true } : null);
    } catch (e: any) {
      showToast(e?.response?.data?.error || "Failed to save invoice", "error");
      return null;
    }
  };

  // ── Save & Print / Share ─────────────────────────────────────────────────
  // Both act on the SAVED invoice (full record from the API, with items and
  // party), not the editing form — the old Print called window.print() on
  // the form and Share shared the form page's URL.
  const loadFullInvoice = async (created: any) => {
    if (!created?.id) return null;
    try {
      const r: any = await api.get(`/api/sales/invoices/${created.id}`);
      return r?.data || created;
    } catch {
      return created;
    }
  };

  const saveAndPrint = async () => {
    setShowShareDrop(false);
    const full = await loadFullInvoice(await handleSave(false));
    if (!full) return;
    // On /sales/invoices/new, saving navigates back to the list (a remount),
    // which would drop an in-page print dialog — open the saved invoice's
    // view instead, where Print / Download is one click.
    if (initialView === "create" && full.id) router.push(`/sales/invoices?id=${full.id}`);
    else setPrintingInvoice(full);
  };

  const saveAndShareWhatsApp = async () => {
    setShowShareDrop(false);
    // Open the tab now (inside the click) so popup blockers allow it.
    const win = window.open("", "_blank");
    const full = await loadFullInvoice(await handleSave(false));
    if (!full) { win?.close(); return; }
    const order = full.order || {};
    const party = getPartyDisplayName(order, full);
    const figs = invoiceFigures(full);
    const company = companyProfile?.companyName || companyProfile?.legalName || "";
    const lines = [
      `Dear ${party},`,
      ``,
      `Thank you for your purchase${company ? ` from ${company}` : ""}.`,
      `Invoice: ${order.invoiceNum || "—"}`,
      `Date: ${full.createdAt ? formatDate(full.createdAt) : formatDate(new Date())}`,
      `Amount: ₹${figs.total.toFixed(2)}`,
      figs.balance > 0 ? `Balance due: ₹${figs.balance.toFixed(2)}` : `Status: Paid`,
    ];
    const digits = String(order.customerPhone || order.customer?.phone || order.dealer?.phone || customerPhone || "").replace(/\D/g, "");
    const phone = digits.length === 10 ? `91${digits}` : digits.length === 12 && digits.startsWith("91") ? digits : "";
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`;
    if (win) win.location.href = url; else window.open(url, "_blank");
    if (!phone) showToast("No valid mobile number on this invoice — pick the contact in WhatsApp", "info");
  };

  const handleDeleteDraft = async (id: string) => {
    try {
      await draftsApi.deleteDraft(id);
      showToast("Draft deleted", "success");
      fetchData();
    } catch (e: any) {
      showToast(e?.response?.data?.error || "Failed to delete draft", "error");
    }
  };

  const loadDraft = (inv: any) => {
    const raw = inv.order || inv;
    // A saved draft's actual content lives on `inv.data` (the Draft row's
    // own Json field, see fetchData's draftRows mapping and
    // DraftsService.saveDraft) — `_rawState` is kept only as a defensive
    // fallback for any other shape this function might ever be called with.
    const rawState = inv.data || raw._rawState || {};
    setDraftId(inv.id);
    const draftPartyType = rawState.partyType || (raw.partyType === "FRANCHISE" || rawState.sourceFranchiseOrderId || rawState.selectedCustomer?.isFranchise ? "FRANCHISE" : raw.partyType === "DEALER" || rawState.selectedCustomer?.isDealer ? "DEALER" : "CUSTOMER");
    setPartyType(draftPartyType);
    if (rawState.sourceFranchiseOrderId || raw.sourceFranchiseOrderId) {
      setSourceFranchiseOrderId(rawState.sourceFranchiseOrderId || raw.sourceFranchiseOrderId);
      setSourceOrderType("FRANCHISE");
    }
    setSelectedCustomer(rawState.selectedCustomer || raw.customer || null);
    setCustomerSearch(rawState.customerSearch || raw.customer?.name || raw.customerName || "");
    setCustomerPhone(rawState.customerPhone || raw.customerPhone || raw.customer?.phone || "");
    setInvoiceDate(rawState.invoiceDate || raw.invoiceDate || purchaseBusinessDate());
    setStateOfSupply(rawState.stateOfSupply || raw.stateOfSupply || "");
    // handleSave stores the typed number as `invoiceNum` (the API payload key).
    setInvoiceNumber(rawState.invoiceNumber || rawState.invoiceNum || raw.invoiceNum || "");
    setPaymentType(rawState.paymentType || raw.paymentType || "CASH");
    setReceivedInput(rawState.receivedInput ?? null);
    setDeliveryCharge(Number(rawState.deliveryCharge ?? raw.deliveryCharges ?? 0) || 0);
    if (rawState.items && rawState.items.length > 0) {
      // Re-fetch lots for a restored draft — stock may have moved since it was saved.
      const legacyTaxInclusive = rawState.priceMode === "with_tax" && rawState.ratesWithoutTax !== true;
      setItems(rawState.items.map((it: LineItem) => {
        const rate = rateWithoutTax(Number(it.rate) || 0, Number(it.taxPct) || 0, legacyTaxInclusive);
        return {
          ...it,
          rate,
          basePrice: rateWithoutTax(Number(it.basePrice) || 0, Number(it.taxPct) || 0, legacyTaxInclusive),
          lotAllocations: it.lotAllocations?.map(allocation => ({ ...allocation, price: rateWithoutTax(Number(allocation.price) || 0, Number(it.taxPct) || 0, legacyTaxInclusive) })),
          batchScope: undefined,
          batchesLoading: false,
        };
      }));
    } else if (raw.orderItems && raw.orderItems.length > 0) {
      setItems(raw.orderItems.map((oi: any) => ({
        id: Math.random().toString(36).slice(2),
        productId: oi.productId || "",
        itemSearch: oi.product?.name || oi.productName || "",
        qty: oi.quantity || 1,
        unit: oi.unit || "NONE",
        rate: oi.price || 0,
        basePrice: oi.price || 0,
        discountPct: oi.discountPct ? Number(oi.discountPct) : oi.discountAmount ? (oi.discountAmount / (oi.quantity * oi.price)) * 100 : 0,
        taxPct: oi.taxPercent || oi.gstRate || 0,
        taxLabel: GST_OPTIONS.find(o => o.value === (oi.taxPercent || oi.gstRate || 0))?.label || "NONE",
        batchNumber: oi.batchNumber || "",
        batches: [],
        lotId: oi.inventoryBatchId || null,
        lotNumber: oi.lotNumber || null,
      })));
    } else {
      setItems([makeItem(), makeItem()]);
    }
    setPriceMode(rawState.priceMode || "without_tax");
    setTermsText(rawState.termsText || raw.termsConditions || "");
    setShowTerms(rawState.showTerms || !!raw.termsConditions);
    setDescription(rawState.description || raw.notes || "");
    setShowDesc(rawState.showDesc || !!raw.notes);
    setRoundOffEnabled(rawState.roundOffEnabled ?? true);
    setView("create");
  };

  // "Duplicate Invoice": a brand-new invoice pre-filled from an existing one —
  // same party, place of supply, items, terms and notes; new number (auto),
  // today's date, nothing paid. The original is untouched.
  const duplicateInvoice = (inv: any) => {
    const order = inv.order || {};
    const lines: any[] = order.orderItems || [];
    openCreate(); // reset everything first, exactly like "New Invoice"

    const pt = (order.partyType || "CUSTOMER") as "CUSTOMER" | "DEALER" | "FRANCHISE";
    const src = pt === "DEALER" ? order.dealer : pt === "FRANCHISE" ? order.buyerFranchise : order.customer;
    setPartyType(pt);
    if (src?.id) {
      const phone = src.phone || src.contact || src.contactNum || order.customerPhone || "";
      setSelectedCustomer({
        id: src.id, name: src.name || order.customerName || "", contact: phone, phone,
        state: src.state || "", gstin: src.gstin || src.gstNumber || "", gstNumber: src.gstin || src.gstNumber || "",
        isFranchise: pt === "FRANCHISE", isDealer: pt === "DEALER", partyType: pt, raw: src,
      });
      setCustomerSearch(src.name || order.customerName || "");
      setCustomerPhone(phone);
    } else {
      // Walk-in / party no longer on file — keep the name so the user can re-pick.
      setCustomerSearch(order.customerName || "");
      setCustomerPhone(order.customerPhone || "");
    }
    setStateOfSupply(order.stateOfSupply || placeOfSupplyOf(src));
    setPaymentType(order.paymentType === "CREDIT" ? "CREDIT" : "CASH");

    if (lines.length) {
      setItems(lines.map((oi: any) => {
        const qty = Number(oi.quantity) || 1;
        const rate = Number(oi.price) || 0;
        const base = qty * rate;
        // Order lines store the tax amount, not always the rate — derive it.
        const storedRate = oi.taxPercent ?? oi.gstRate ?? oi.product?.taxPercent;
        const taxPct = storedRate != null ? Number(storedRate)
          : base > 0 && oi.taxAmount != null ? Math.round((Number(oi.taxAmount) / base) * 1000) / 10 : 0;
        const discountPct = oi.discountPct ? Number(oi.discountPct)
          : oi.discountAmount && base > 0 ? (Number(oi.discountAmount) / base) * 100 : 0;
        return {
          ...makeItem(),
          productId: oi.productId || "",
          sku: oi.product?.sku,
          itemSearch: oi.product?.name || oi.productName || "",
          qty, unit: oi.unit || "NONE", rate, basePrice: rate,
          discountPct: Math.round(discountPct * 100) / 100,
          taxPct,
          taxLabel: GST_OPTIONS.find(o => o.value === taxPct)?.label || "NONE",
        };
      }));
    }
    if (inv.termsAndConditions) { setTermsText(inv.termsAndConditions); setShowTerms(true); }
    const notes = inv.description || inv.notes;
    if (notes) { setDescription(notes); setShowDesc(true); }
    showToast(`Copied ${order.invoiceNum || "invoice"} — review and save as a new invoice`, "success");
  };

  const handlePrint = (inv: any) => {
    setPrintingInvoice(inv);
  };

  // Back discards unsaved edits. It used to auto-save a server draft whenever
  // anything was entered; a draft is now created only by the explicit
  // "Save Draft" button (openCreate resets the form for the next invoice).
  const handleBack = () => {
    if (initialView === "create") {
      router.push("/sales/invoices");
    } else {
      setView("list");
    }
  };

  const filtered = invoices.filter(inv => {
    const partyName = getPartyDisplayName(inv.order, inv);
    const matchSearch = !search ||
      (inv.order?.invoiceNum || "").toLowerCase().includes(search.trim().toLowerCase()) ||
      partyName.toLowerCase().includes(search.trim().toLowerCase());
    // Match on the payment status derived from confirmed payments, so the
    // filter always agrees with the Status column.
    const matchStatus = statusFilter === "ALL" || invoiceFigures(inv).status === statusFilter;
    return matchSearch && matchStatus;
  });

  // Drafts and cancelled invoices aren't sales; partial payments count as received.
  const billed       = filtered.map(invoiceFigures).filter(f => f.status !== "DRAFT" && f.status !== "CANCELLED");
  const totalAmt     = billed.reduce((s, f) => s + f.total, 0);
  const receivedAmt  = billed.reduce((s, f) => s + f.paid, 0);
  const balanceAmt   = billed.reduce((s, f) => s + f.balance, 0);

  const currentPartyList = useMemo(() => {
    if (partyType === "FRANCHISE") return franchises;
    if (partyType === "DEALER") return dealers;
    if (isFranchiseUser && user?.franchiseId) {
      return customers.filter((c: any) => c.franchiseId === user.franchiseId);
    }
    // HQ's customers include legacy rows saved with no franchiseId (which
    // means HQ). Previously an empty selection (super admin whose login has
    // no franchiseId) matched ONLY null-franchise customers, hiding every
    // customer actually saved under HQ → "No customers found".
    const hqId = franchises.find((f: any) => f.isHQ)?.id;
    const scope = selectedFranchiseId || hqId || "";
    return customers.filter((c: any) =>
      c.franchiseId ? c.franchiseId === scope : (!scope || scope === hqId)
    );
  }, [partyType, franchises, dealers, customers, isFranchiseUser, user?.franchiseId, selectedFranchiseId]);

  // The branch <select> shows its first option (HQ) when its value is "" —
  // make the state actually match what's displayed once branches load, so
  // the customer list and the saved invoice both use HQ, not "no branch".
  useEffect(() => {
    if (isFranchiseUser || !franchises.length) return;
    if (!selectedFranchiseId || !franchises.some((f: any) => f.id === selectedFranchiseId)) {
      const hq = franchises.find((f: any) => f.isHQ) || franchises[0];
      if (hq?.id) setSelectedFranchiseId(hq.id);
    }
  }, [franchises, isFranchiseUser, selectedFranchiseId]);
  // While a party is selected its own name is in the box: list all then.
  const partyQuery = selectedCustomer && customerSearch === selectedCustomer.name ? "" : customerSearch;
  const filteredCustomers = dedupeById(currentPartyList).filter((c: any) =>
    partyInOption(partyOption, c) && matchesSearch(partyQuery, c.name, c.customerCode, c.code, c.contact, c.contactNum, c.phone, c.location, c.address, c.gstNumber)
  );

  // ── Print / Download dialog ──────────────────────────────────────────────
  // Built once and rendered by EVERY view below (list, invoice details,
  // create). It used to live only in the list view's JSX, so Print /
  // Download on the invoice details page (an early return) set
  // printingInvoice and nothing rendered — the button appeared dead.
  // Lines carry the saved values (discount %, unit, SKU, the GST rate the
  // saved tax was charged at) and the saved total is passed through, so the
  // document matches the invoice exactly. Read-only: printing never writes.
  const printDialog = printingInvoice ? (() => {
    const pOrder = printingInvoice.order || {};
    const figs = invoiceFigures(printingInvoice);
    const statusLabel = figs.status === "PAID" ? "Paid" : figs.status === "PARTIAL" ? "Partially Paid" : figs.status === "UNPAID" ? "Unpaid" : figs.status === "CANCELLED" ? "Cancelled" : "Draft";
    return (
      <GSTInvoice
        order={{
          ...printingInvoice,
          id: printingInvoice.id,
          stateOfSupply: pOrder.stateOfSupply,
          poNumber: pOrder.invoiceNum ? (pOrder.invoiceNum.startsWith('INV') ? pOrder.invoiceNum : `INV-${pOrder.invoiceNum}`) : undefined,
          createdAt: printingInvoice.createdAt,
          // The delivery charge is on the order; without it here the print
          // showed it as "Other Charges" or folded it into the round-off.
          freightCost: Number(pOrder.deliveryCharge || pOrder.shippingAmount || pOrder.freightCost || 0),
          items: (pOrder.orderItems || []).map((it: any) => {
            return {
              itemName: it.product?.name || "Unknown Item",
              sku: it.product?.sku || undefined,
              quantity: it.quantity,
              unit: it.unit && it.unit !== "NONE" ? it.unit : undefined,
              price: it.price,
              discountPct: Number(it.discountPct) || 0,
              // Rate the saved line tax was actually charged at.
              gstRate: savedLineTaxRate(it, it.product?.taxPercent) ?? 0,
              hsnCode: it.product?.hsnCode || '—'
            };
          })
        }}
        vendor={
          pOrder.partyType === "FRANCHISE"
            // order.franchise is the seller (HQ); the bill is to buyerFranchise.
            ? (pOrder.buyerFranchise || { name: pOrder.customerName || 'Franchise' })
            : pOrder.partyType === "DEALER"
            ? (pOrder.dealer || { name: pOrder.customerName || 'Dealer', phone: pOrder.dealer?.phone, address: pOrder.dealer?.address })
            : (pOrder.customer || { name: pOrder.customerName || 'Walk-In Customer' })
        }
        companyDetails={companyProfile || FALLBACK_COMPANY}
        sellerFranchiseId={pOrder.franchiseId}
        documentType="TAX_INVOICE"
        savedGrandTotal={figs.total}
        paymentSummary={{ status: statusLabel, paid: figs.paid, balance: figs.balance }}
        onClose={() => setPrintingInvoice(null)}
      />
    );
  })() : null;

  // ══════════════════════════════════════════════════════════════════════════
  // TAX INVOICE DEEP-LINK VIEW (read-only, populated from ?id= param)
  // ══════════════════════════════════════════════════════════════════════════
  const editInvoiceModal = (
        <EditInvoiceModal
          invoiceId={editingInvoiceId}
          products={products}
          onClose={() => setEditingInvoiceId(null)}
          onSaved={async (id) => {
            setEditingInvoiceId(null);
            void fetchData();
            if (viewInvoice) setViewInvoice((await api.get(`/api/sales/invoices/${id}`)).data);
          }}
        />
  );

  if (viewInvoice) {
    const inv = viewInvoice;
    const order = inv.order || {};
    const items = order.orderItems || [];
    const customer = order.customer || {};
    const dealer = order.dealer || {};
    // The party details below describe the buyer; order.franchise is the seller.
    const franchise = order.partyType === "FRANCHISE" ? order.buyerFranchise || {} : {};
    const invoice = inv;
    const payments = inv.payments || [];
    // Same paid / balance / status rules as the list and Excel export.
    const figs = invoiceFigures(inv);
    const paidAmt = figs.paid;
    const balance = figs.balance;
    const statusStyle = STATUS_STYLES[figs.status] || STATUS_STYLES.DRAFT;
    const isValidPayment = (p: any) => !p.isCancelled && (p.status === "PAID" || p.status === "SUCCESS");

    const partyTypeLabel = invoicePartyLabel(order);
    const partyPhone = customer.phone || customer.contact || dealer.phone || franchise.contactNum || order.customerPhone || "—";
    const partyEmail = customer.email || dealer.email || franchise.email || "—";
    const partyGstin = customer.gstNumber || customer.gstin || dealer.gstNumber || dealer.gstin || franchise.gstin || "—";
    const partyGstType = customer.gstType || dealer.gstType || (partyGstin !== "—" ? "Registered Business" : "Unregistered / Consumer");
    const billingAddress = customer.billingAddress || customer.address || dealer.address || franchise.location || "—";
    const shippingAddress = customer.shippingAddress || customer.address || dealer.address || franchise.location || "—";

    // As in the GST reports: the saved place of supply against the seller's state.
    const totalTax = Number(inv.taxAmount || 0);
    const savedGstLines = gstLines(totalTax, isInterState(order.stateOfSupply, sellerState));

    const deliveryCharge = Number(order.deliveryCharge || order.shippingAmount || order.freightCost || 0);
    const discountAmount = Number(order.discountAmount || order.discount || 0);
    // POS bills round the total up but don't store Invoice.roundOff, so
    // derive it — otherwise ₹35 + ₹1.75 tax shows a ₹37.00 total with no
    // visible reason.
    const grandTotal = Number(inv.finalAmount || 0);
    const roundOffAmt = Number(inv.roundOff || 0) !== 0
      ? Number(inv.roundOff)
      : Math.round((grandTotal - (Number(order.subTotal || 0) - discountAmount + deliveryCharge + totalTax)) * 100) / 100;

    return (
      <div className="flex flex-col bg-gray-50 dark:bg-background text-gray-800 dark:text-slate-100 min-h-screen w-full min-w-0">
        {editInvoiceModal}
        {/* Top bar */}
        <div className="bg-white dark:bg-card border-b border-gray-200 dark:border-white/5 px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 shrink-0 shadow-2xs w-full min-w-0">
          <div className="flex flex-1 items-center gap-3 min-w-0">
            <button
              onClick={() => {
                setViewInvoice(null);
                window.history.replaceState({}, "", window.location.pathname);
              }}
              className="p-1.5 hover:bg-gray-100 dark:hover:bg-white/5 rounded-xl text-gray-500 dark:text-slate-400 transition-colors shrink-0 cursor-pointer"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white break-words">
                  Sale Invoice — {order.invoiceNum || (figs.status === "DRAFT" ? "Draft" : "—")}
                </h2>
                <span className={clsx("inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0", statusStyle.color, statusStyle.bg, statusStyle.border)}>
                  {statusStyle.label}
                </span>
              </div>
              {order.sourceProformaInvoiceId && (
                <p className="text-xs text-gray-400 dark:text-slate-500 mt-0.5 truncate">
                  Source Proforma: <span className="font-mono font-semibold text-[#f58220]">{order.sourceProformaNumber || order.sourceProformaInvoiceId}</span>
                </p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center gap-2 xl:justify-end xl:shrink-0">
            <button
              onClick={() => handlePrint(inv)}
              className="h-9 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-card border border-slate-300 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5 rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-2xs"
            >
              <Printer size={14} />
              <span>Print / Download</span>
            </button>
            {invoice.id && balance > 0.01 && invoice.status !== "CANCELLED" && (
              <button
                onClick={() => router.push(
                  `/sales/payment-in?invoiceId=${invoice.id}&partyType=${order.partyType || "CUSTOMER"}&partyId=${order.partyId || order.customerId || ""}`
                )}
                className="h-9 px-3.5 text-xs font-semibold text-white bg-[#f58220] hover:bg-[#e8740e] rounded-xl transition-all shadow-sm active:scale-95 cursor-pointer inline-flex items-center justify-center whitespace-nowrap"
              >
                Record Payment
              </button>
            )}
            {invoice.id && figs.status !== "DRAFT" && figs.status !== "CANCELLED" && (
              <button
                onClick={() => setEditingInvoiceId(invoice.id)}
                className="h-9 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-card border border-slate-300 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5 rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-2xs"
              >
                <Pencil size={14} />
                <span>Edit Invoice</span>
              </button>
            )}
            {figs.status === "DRAFT" ? (
              // A draft isn't posted yet — there's no invoice to raise a challan against.
              <button
                onClick={() => { setViewInvoice(null); loadDraft(inv); }}
                className="h-9 px-3.5 text-xs font-semibold text-white bg-[#f58220] hover:bg-[#e8740e] rounded-xl transition-all shadow-sm active:scale-95 cursor-pointer inline-flex items-center justify-center whitespace-nowrap"
              >
                Edit Draft
              </button>
            ) : (
              <button
                onClick={() => router.push(`/sales/delivery-challan?sourceInvoiceId=${order.id || inv.orderId}`)}
                className="h-9 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-card border border-slate-300 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5 rounded-xl transition-colors cursor-pointer inline-flex items-center justify-center whitespace-nowrap"
              >
                Create Delivery Challan
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-3 sm:p-4 md:p-6 w-full min-w-0">
         <div className="space-y-4 w-full min-w-0">
          {/* Party Details & Invoice Information */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full min-w-0">
            {/* Customer / Party Card */}
            <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 p-4 sm:p-5 w-full min-w-0 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/5 pb-2.5">
                <span className="text-xs font-semibold text-gray-400 dark:text-slate-500 uppercase tracking-wider">Customer / Party Details</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-orange-50 dark:bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-500/20">
                  {partyTypeLabel}
                </span>
              </div>
              <div>
                <p className="text-base font-bold text-gray-900 dark:text-white truncate">{getPartyDisplayName(order, inv)}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2.5 text-xs text-gray-600 dark:text-slate-300">
                  <div>
                    <span className="text-gray-400 dark:text-slate-500 block text-[11px]">Phone</span>
                    <span className="font-medium text-gray-800 dark:text-slate-200">{partyPhone}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 dark:text-slate-500 block text-[11px]">Email</span>
                    <span className="font-medium text-gray-800 dark:text-slate-200 truncate block">{partyEmail}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 dark:text-slate-500 block text-[11px]">GSTIN</span>
                    <span className="font-mono font-medium text-gray-800 dark:text-slate-200">{partyGstin}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 dark:text-slate-500 block text-[11px]">GST Type</span>
                    <span className="font-medium text-gray-800 dark:text-slate-200">{partyGstType}</span>
                  </div>
                </div>
                <div className="mt-3 pt-2.5 border-t border-gray-100 dark:border-white/5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-gray-400 dark:text-slate-500 block text-[11px]">Billing Address</span>
                    <p className="text-gray-700 dark:text-slate-300 mt-0.5 leading-relaxed">{billingAddress}</p>
                  </div>
                  <div>
                    <span className="text-gray-400 dark:text-slate-500 block text-[11px]">Shipping Address</span>
                    <p className="text-gray-700 dark:text-slate-300 mt-0.5 leading-relaxed">{shippingAddress}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Invoice Information Card */}
            <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 p-4 sm:p-5 w-full min-w-0 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/5 pb-2.5">
                <span className="text-xs font-semibold text-gray-400 dark:text-slate-500 uppercase tracking-wider">Sale Invoice Details</span>
                <span className="text-[11px] font-mono font-bold text-gray-700 dark:text-slate-300">
                  {order.orderType || "TAX_INVOICE"}
                </span>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500 dark:text-slate-400">Invoice Number</span>
                  <span className="font-mono font-bold text-gray-900 dark:text-white">{order.invoiceNum || (figs.status === "DRAFT" ? "Not yet numbered" : "—")}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 dark:text-slate-400">Invoice Date</span>
                  <span className="text-gray-800 dark:text-slate-200 font-medium">{inv.createdAt ? formatDate(inv.createdAt) : "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 dark:text-slate-400">State / Place of Supply</span>
                  <span className="text-gray-800 dark:text-slate-200 font-medium">{order.stateOfSupply || customer.state || "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 dark:text-slate-400">Payment Mode</span>
                  <span className="text-gray-800 dark:text-slate-200 font-medium">{order.paymentType || "CASH"}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-gray-100 dark:border-white/5">
                  <span className="text-gray-500 dark:text-slate-400">Payment Status</span>
                  <span className={clsx("font-bold text-xs px-2 py-0.5 rounded-full border", statusStyle.color, statusStyle.bg, statusStyle.border)}>
                    {statusStyle.label}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {invoice.id && figs.status !== "DRAFT" && figs.status !== "CANCELLED" && <InvoiceInventoryStatus invoiceId={invoice.id} orderId={order.id || invoice.orderId} onPosted={async () => { const response = await api.get(`/api/sales/invoices/${invoice.id}`); setViewInvoice(response.data); }} />}
          {/* Products Sold Table */}
          {invoice.id && figs.status !== "DRAFT" && <InvoiceEWayBills invoiceId={invoice.id} cancelled={figs.status === "CANCELLED"} />}
          <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 overflow-hidden w-full min-w-0 shadow-2xs">
            <div className="px-4 py-2.5 border-b border-gray-100 dark:border-white/5 bg-gray-50/60 dark:bg-white/[0.02] flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide">Products Sold</span>
              <span className="text-xs text-gray-400 dark:text-slate-500">{items.length} {items.length === 1 ? 'item' : 'items'}</span>
            </div>
            <div className="overflow-x-auto custom-scrollbar w-full max-w-full">
              <table className="w-full text-sm min-w-[720px]">
                <thead>
                  <tr className="bg-gray-50/75 dark:bg-white/[0.02] border-b border-gray-200 dark:border-white/5 text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wider">
                    <th className="px-4 py-2.5 text-left w-8">#</th>
                    <th className="px-4 py-2.5 text-left">Product & SKU</th>
                    <th className="px-4 py-2.5 text-center">Qty</th>
                    <th className="px-4 py-2.5 text-center">UOM</th>
                    <th className="px-4 py-2.5 text-right">Selling Price</th>
                    <th className="px-4 py-2.5 text-right">Discount</th>
                    <th className="px-4 py-2.5 text-center">GST %</th>
                    <th className="px-4 py-2.5 text-right">Tax Amt</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                  {items.map((it: any, idx: number) => {
                    const skuCode = it.product?.sku || it.sku || (it.productId ? String(it.productId).slice(0, 8).toUpperCase() : "—");
                    const discountVal = it.discountPct ? `${Math.round(it.discountPct * 100) / 100}%` : (it.discountAmount ? `₹${Number(it.discountAmount).toFixed(2)}` : "—");
                    return (
                      <tr key={it.id || idx} className="hover:bg-orange-50/20 dark:hover:bg-white/[0.02] transition-colors">
                        <td className="px-4 py-2.5 text-xs text-gray-400 dark:text-slate-500">{idx + 1}</td>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-gray-900 dark:text-white">{it.product?.name || it.productName || "—"}</div>
                          <div className="text-[11px] text-gray-500 dark:text-slate-400 font-mono">SKU: {skuCode}</div>
                          {it.batchNumber && <div className="text-[10px] text-gray-500 dark:text-slate-400">Batch: {it.batchNumber}</div>}
                        </td>
                        <td className="px-4 py-2.5 text-center font-semibold text-gray-900 dark:text-slate-100">{it.quantity}</td>
                        <td className="px-4 py-2.5 text-center text-gray-500 dark:text-slate-400">{it.unit || it.product?.unit || "PC"}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-gray-800 dark:text-slate-200">₹{Number(it.price || 0).toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-gray-500 dark:text-slate-400">{discountVal}</td>
                        <td className="px-4 py-2.5 text-center text-gray-500 dark:text-slate-400">
                          {(() => {
                            // Saved lines keep the tax amount, not the rate — the rate is the one that tax was charged at.
                            const rate = savedLineTaxRate(it, it.taxPercent ?? it.gstRate ?? it.product?.taxPercent);
                            return rate != null ? `${rate}%` : "—";
                          })()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-gray-600 dark:text-slate-300">₹{Number(it.taxAmount || 0).toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-gray-900 dark:text-white">₹{Number(it.totalAmount || 0).toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Financial Totals + Sales Payment History */}
          <div className="flex flex-col lg:flex-row gap-4 items-stretch lg:items-start w-full min-w-0">
            {/* Sales Payment History */}
            <div className="flex-1 bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 p-4 min-w-0 shadow-2xs">
              <div className="flex items-center justify-between mb-3 border-b border-gray-100 dark:border-white/5 pb-2">
                <p className="text-xs font-semibold text-gray-400 dark:text-slate-500 uppercase tracking-wider">Sales Payment Transactions</p>
                <span className="text-xs text-gray-400 dark:text-slate-500">{payments.length} {payments.length === 1 ? 'record' : 'records'}</span>
              </div>
              {payments.length === 0 ? (
                <p className="text-xs text-gray-400 dark:text-slate-500 py-4 text-center italic">No payment transactions recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {payments.map((p: any, i: number) => (
                    <div key={i} className="flex justify-between items-center gap-3 text-sm py-2 px-3 rounded-lg bg-gray-50/50 dark:bg-white/[0.02] border border-gray-100 dark:border-white/5">
                      <div className="min-w-0">
                        <span className={clsx("font-medium text-gray-800 dark:text-slate-200 block text-xs truncate", !isValidPayment(p) && "line-through opacity-60")}>
                          {p.paymentNumber ? `${p.paymentNumber} · ` : ""}{p.paymentMode || p.method || "Payment"} {p.reference ? `(${p.reference})` : ""}
                        </span>
                        <span className="text-[11px] text-gray-400 dark:text-slate-500">
                          {p.createdAt ? formatDate(p.createdAt) : ""}
                          {p.isCancelled ? " • Cancelled" : isValidPayment(p) ? " • Settled" : ` • ${p.status}`}
                        </span>
                      </div>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm shrink-0">
                        ₹{Number(p.paidAmount || p.amount || 0).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Financial Summary card */}
            {/* lg:w-[22rem] — the previous lg:w-88 isn't a Tailwind v3 class, so this card
                went full-width and crushed the payments panel beside it. */}
            <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 p-4 sm:p-5 w-full lg:w-[22rem] shrink-0 space-y-2.5 shadow-2xs">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-slate-400">Subtotal</span>
                <span className="font-mono font-semibold text-gray-700 dark:text-slate-200">₹{(order.subTotal || 0).toFixed(2)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-slate-400">Discount</span>
                  <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">-₹{discountAmount.toFixed(2)}</span>
                </div>
              )}
              {deliveryCharge > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-slate-400">Delivery / Shipping</span>
                  <span className="font-mono text-gray-700 dark:text-slate-200">+₹{deliveryCharge.toFixed(2)}</span>
                </div>
              )}
              {totalTax > 0 && (
                <div className="pt-2 border-t border-gray-100 dark:border-white/5 space-y-1.5 text-xs">
                  {savedGstLines.map(line => (
                    <div key={line.label} className="flex justify-between text-gray-600 dark:text-slate-400">
                      <span>{line.label}</span>
                      <span className="font-mono">₹{line.amount.toFixed(2)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between font-semibold text-gray-700 dark:text-slate-300">
                    <span>Total Tax</span>
                    <span className="font-mono">₹{totalTax.toFixed(2)}</span>
                  </div>
                </div>
              )}
              {Math.abs(roundOffAmt) >= 0.01 && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-slate-400">Round Off</span>
                  <span className="font-mono text-gray-600 dark:text-slate-300">{roundOffAmt > 0 ? "+" : "−"}₹{Math.abs(roundOffAmt).toFixed(2)}</span>
                </div>
              )}
              <div className="pt-2.5 border-t border-gray-200 dark:border-white/10 flex justify-between items-center">
                <span className="font-bold text-gray-800 dark:text-white">Grand Total</span>
                <span className="text-lg font-bold font-mono text-[#f58220]">₹{grandTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm pt-1">
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">Amount Paid</span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">₹{paidAmt.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold pt-1 border-t border-gray-100 dark:border-white/5">
                <span className={balance > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}>
                  {balance > 0 ? "Outstanding Balance" : "Balance Due"}
                </span>
                <span className={clsx("font-mono", balance > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400")}>
                  ₹{balance.toFixed(2)}
                </span>
              </div>
            </div>
          </div>
         </div>
        </div>
        {printDialog}
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CREATE VIEW — Full-page form
  // ══════════════════════════════════════════════════════════════════════════
  if (view === "create") {
    return (
      <div className="flex flex-col bg-gray-50 dark:bg-background text-gray-800 dark:text-slate-100 min-h-screen w-full min-w-0">

        {/* Top bar */}
        <div className="bg-white dark:bg-card border-b border-gray-200 dark:border-white/5 px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 shadow-2xs w-full min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={handleBack} className="p-1.5 hover:bg-gray-100 dark:hover:bg-white/5 rounded-xl text-gray-500 dark:text-slate-400 transition-colors cursor-pointer shrink-0">
              <ArrowLeft size={18} />
            </button>
            <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white truncate">
              {draftId ? "Edit Draft Invoice" : "New Sale Invoice"}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            {!isFranchiseUser && (
              <select
                value={selectedFranchiseId}
                onChange={e => setSelectedFranchiseId(e.target.value)}
                className="text-xs font-semibold border border-gray-200 dark:border-white/10 rounded-xl px-3 py-2 outline-none bg-white dark:bg-[#13151f] text-gray-700 dark:text-slate-200"
              >
                {franchises.length === 0 && <option value="" className="dark:bg-card">No branches found</option>}
                {franchises.map((f: any) => (
                  <option key={f.id} value={f.id} className="dark:bg-card">{f.name}</option>
                ))}
              </select>
            )}
            <span className="text-xs text-gray-400 dark:text-slate-500">
              Invoice No: <span className="text-[#f58220] font-bold font-mono">{invoiceNumber || "Auto"}</span>
            </span>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-3 sm:p-4 md:p-6 space-y-4 w-full min-w-0">

          {/* Customer + Invoice Details */}
          <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 p-4 sm:p-5 w-full min-w-0 shadow-2xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-8 w-full min-w-0">
              {/* Left: Customer / Party */}
              <div className="space-y-3 sm:space-y-4 min-w-0">
                {!sourceFranchiseOrderId && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1.5">Party Type</label>
                    <div className="flex flex-wrap items-center border border-gray-200 dark:border-white/10 rounded-xl overflow-hidden bg-white dark:bg-[#13151f] w-fit p-0.5">
                      {partyOptions(isFranchiseUser).map(pt => (
                        <button
                          key={pt.value}
                          type="button"
                          onClick={() => {
                            if (partyOption === pt.value) return;
                            setPartyType(basePartyType(pt.value));
                            setPickedOption(pt.value);
                            setSelectedCustomer(null);
                            setStateOfSupply("");
                            setCustomerSearch("");
                            setCustomerPhone("");
                          }}
                          className={clsx(
                            "px-3 py-1.5 text-xs font-semibold transition-colors rounded-lg",
                            partyOption === pt.value
                              ? "bg-[#f58220] text-white shadow-2xs"
                              : "text-gray-600 dark:text-slate-400 hover:bg-gray-50 dark:hover:bg-white/5"
                          )}
                        >
                          {pt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1.5">
                    {PARTY_OPTION_LABEL[partyOption]} *
                  </label>
                  <SearchAutocomplete<any>
                    id="inv-party-search"
                    label={partyType === "FRANCHISE" ? "Franchise" : partyType === "DEALER" ? "Dealer" : "Customer"}
                    placeholder={
                      partyType === "FRANCHISE"
                        ? "Search Franchise by Name/Phone"
                        : partyType === "DEALER"
                        ? "Search Dealer by Name/Phone"
                        : "Search by Name/Phone"
                    }
                    minChars={0}
                    value={customerSearch}
                    onInputChange={text => {
                      setCustomerSearch(text);
                      // The invoice is saved with selectedCustomer.id: editing the
                      // name away from it must drop that id.
                      if (selectedCustomer && text !== selectedCustomer.name) { setSelectedCustomer(null); setCustomerPhone(""); setStateOfSupply(""); }
                    }}
                    onClear={() => { setCustomerSearch(""); setSelectedCustomer(null); setCustomerPhone(""); setStateOfSupply(""); }}
                    options={filteredCustomers}
                    getOptionKey={(c: any) => c.id}
                    inputClassName="rounded-xl text-xs sm:text-sm border-gray-300"
                    onSelect={selectCustomer}
                    renderOption={(c: any) => (
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-left min-w-0">
                          <div className="text-xs sm:text-sm font-medium text-gray-800 dark:text-white truncate">{c.name}</div>
                          <div className="text-[11px] text-gray-400 dark:text-slate-500 truncate">
                            {[c.customerCode || c.code, c.phone || c.contact || c.contactNum || c.location || c.address].filter(Boolean).join(" · ") || "—"}
                          </div>
                        </div>
                        {(c.balance !== undefined && c.balance !== 0) && (
                          <div className="flex items-center gap-1 bg-green-100 dark:bg-green-500/20 text-green-700 dark:text-green-400 text-xs font-semibold px-2 py-0.5 rounded shrink-0" title="Balance">
                            ₹{c.balance}<Check size={10} />
                          </div>
                        )}
                      </div>
                    )}
                    footer={partyType !== "FRANCHISE" ? (close => (
                      <button
                        type="button"
                        className="w-full flex items-center gap-2 px-3 py-2 text-xs sm:text-sm text-[#f58220] dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-500/10"
                        onClick={() => {
                          const isPhone = /^[\d\s\-+()]{6,}$/.test(customerSearch.trim());
                          setNewParty(prev => ({
                            ...prev,
                            name: isPhone ? "" : customerSearch.trim(),
                            phone: isPhone ? customerSearch.trim() : "",
                          }));
                          close();
                          setShowAddParty(true);
                        }}
                      >
                        <span className="w-5 h-5 rounded-full bg-orange-100 dark:bg-orange-500/20 flex items-center justify-center text-[#f58220] font-bold text-base leading-none">+</span>
                        Add {partyType === "DEALER" ? "Dealer" : "Party"}
                      </button>
                    )) : undefined}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1.5">Phone</label>
                  <div className="relative">
                    <input
                      type="tel"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-3 py-2 pr-8 text-xs sm:text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-[#13151f] placeholder-gray-400 dark:placeholder:text-slate-500 transition-colors"
                      placeholder="Phone Number"
                      value={customerPhone}
                      onChange={e => setCustomerPhone(e.target.value.replace(/\D/g, ""))}
                    />
                    {customerPhone && (
                      <button
                        type="button"
                        onClick={() => setCustomerPhone("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-300 hover:text-red-500 dark:hover:text-red-400 transition-colors"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Right: Invoice Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 min-w-0">
                <div>
                  <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1.5">Invoice Number</label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Auto"
                      value={invoiceNumber}
                      onChange={(e) => setInvoiceNumber(e.target.value)}
                      className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-3 py-2 pr-8 text-xs sm:text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-[#13151f] placeholder-gray-400 dark:placeholder:text-slate-500"
                    />
                    {invoiceNumber && (
                      <button
                        type="button"
                        onClick={() => setInvoiceNumber("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1.5">Invoice Date</label>
                  <div className="relative" ref={calendarRef}>
                    <button
                      type="button"
                      disabled={!canBackdate}
                      title={canBackdate ? undefined : "Branch bills are saved with today's date"}
                      onClick={() => setShowCalendar(v => !v)}
                      className="w-full flex items-center justify-between disabled:opacity-70 disabled:cursor-not-allowed text-xs sm:text-sm text-gray-700 dark:text-slate-200 border border-gray-300 dark:border-white/10 rounded-xl px-3 py-2 bg-white dark:bg-[#13151f] hover:border-orange-400 transition-colors"
                    >
                      <span className="truncate">{formatDate((canBackdate && invoiceDate ? invoiceDate : purchaseBusinessDate()) + "T00:00:00")}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {canBackdate && invoiceDate && invoiceDate !== purchaseBusinessDate() && (
                          <X
                            size={14}
                            className="text-slate-600 dark:text-slate-300 hover:text-red-500 dark:hover:text-red-400 transition-colors"
                            onClick={(e) => { e.stopPropagation(); setInvoiceDate(purchaseBusinessDate()); }}
                          />
                        )}
                        <Calendar size={14} className="text-[#f58220]" />
                      </div>
                    </button>
                    {showCalendar && (
                      <div className="absolute right-0 top-full mt-1.5 z-[200]">
                        <MiniCalendar value={invoiceDate} min={purchaseBusinessDate(new Date(Date.now() - 31 * 86_400_000))} max={purchaseBusinessDate()} onChange={setInvoiceDate} onClose={() => setShowCalendar(false)} />
                      </div>
                    )}
                  </div>
                </div>
                <div className="col-span-1 sm:col-span-2">
                  <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1.5">Place of Supply (State) *</label>
                  <StateSelect value={stateOfSupply} onChange={setStateOfSupply} className="w-full border border-gray-300 dark:border-white/10 rounded-xl px-3 py-2 bg-white dark:bg-[#13151f] text-xs sm:text-sm text-gray-700 dark:text-slate-200 outline-none focus:border-orange-400 transition-colors" />
                </div>
              </div>
            </div>
          </div>

          {/* Items Table */}
          <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 overflow-hidden w-full min-w-0 shadow-2xs">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 dark:border-white/5 bg-gray-50/60 dark:bg-white/[0.02]">
              <span className="text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wide">Items</span>
              <div className="relative" ref={priceDropRef}>
                <button
                  type="button"
                  onClick={() => setShowPriceDrop(v => !v)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-gray-600 dark:text-slate-300 border border-gray-200 dark:border-white/10 rounded-lg px-2.5 py-1 bg-white dark:bg-[#13151f] hover:border-orange-400 transition-colors"
                >
                  Price: {priceMode === "without_tax" ? "Excl. Tax" : "Incl. Tax"}
                  <ChevronDown size={12} />
                </button>
                {showPriceDrop && (
                  <div className="absolute top-full right-0 mt-1 bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-xl shadow-xl text-xs w-48 z-50 overflow-hidden">
                    <button className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/5 text-gray-700 dark:text-slate-200 font-medium" onClick={() => { setPriceMode("without_tax"); setShowPriceDrop(false); }}>Excl. Tax (Without Tax)</button>
                    <button className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/5 text-gray-700 dark:text-slate-200 font-medium" onClick={() => { setPriceMode("with_tax"); setShowPriceDrop(false); }}>Incl. Tax (With Tax)</button>
                  </div>
                )}
              </div>
            </div>

            <div className="overflow-x-auto custom-scrollbar w-full max-w-full">
              <table className="invoice-items-table w-full text-sm border-collapse min-w-[760px]">
                <thead>
                  <tr className="bg-gray-50/75 dark:bg-white/[0.02] border-b border-gray-200 dark:border-white/5 text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wider">
                    <th className="w-8 px-3 py-2.5 text-center">#</th>
                    <th className="px-3 py-2.5 text-left">Item</th>
                    <th className="w-64 px-3 py-2.5 text-left">Stock &amp; Lot Allocation</th>
                    <th className="w-16 px-2 py-2.5 text-center">Qty</th>
                    <th className="w-24 px-2 py-2.5 text-center">Unit</th>
                    <th className="w-24 px-3 py-2.5 text-right">Price/Unit</th>
                    <th className="w-16 px-2 py-2.5 text-center">Disc%</th>
                    <th className="w-36 px-2 py-2.5 text-center">Tax</th>
                    <th className="w-24 px-3 py-2.5 text-right">Amount</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                  {items.map((item, idx) => {
                    const factor = lineBaseQty({ ...item, qty: 1 }) || 1;
                    const manualClaims: Record<string, number> = {};
                    for (const peer of items) if (peer.id !== item.id && peer.productId === item.productId) {
                      const peerFactor = lineBaseQty({ ...peer, qty: 1 }) || 1;
                      for (const allocation of peer.lotAllocations ?? (peer.lotId ? [{ lotId: peer.lotId, quantity: peer.qty }] : [])) manualClaims[allocation.lotId] = (manualClaims[allocation.lotId] || 0) + allocation.quantity * peerFactor / factor;
                    }
                    const { discAmt, taxAmt, amount } = computeRow(item);
                    // Trimmed, case-insensitive; one row per product id.
                    const filtProd = dedupeById(products).filter(p =>
                      matchesSearch(item.productId ? "" : item.itemSearch, p.name, p.sku, p.inventorySku, p.barcode)
                    ).slice(0, 10);

                    return (
                      <tr key={item.id} className="border-b border-gray-100 dark:border-white/5 hover:bg-orange-50/20 dark:hover:bg-white/[0.02] group transition-colors">
                        <td className="px-3 py-2.5 text-center text-xs text-gray-400 dark:text-slate-500">{idx + 1}</td>

                        {/* ITEM */}
                        <td className="px-3 py-2" style={{ position: "relative", overflow: "visible" }}>
                          <div className="flex items-center gap-1 w-full">
                            <input aria-label="Search item"
                              className="flex-1 text-sm text-gray-700 dark:text-white outline-none bg-transparent placeholder-gray-400 dark:placeholder:text-slate-500 min-w-0"
                              placeholder="Search item..."
                              value={item.itemSearch}
                              onClick={e => openItemDropdownFor(item.id, e.currentTarget)}
                              onFocus={e => openItemDropdownFor(item.id, e.currentTarget)}
                              onChange={e => {
                                updateItem(idx, "itemSearch", e.target.value);
                                updateItem(idx, "productId", "");
                                openItemDropdownFor(item.id, e.currentTarget);
                              }}
                            />
                            {item.itemSearch && (
                              <X
                                size={12}
                                className="text-slate-400 cursor-pointer hover:text-slate-600 dark:hover:text-slate-200 transition-colors shrink-0"
                                onClick={() => { updateItem(idx, "itemSearch", ""); updateItem(idx, "productId", ""); }}
                              />
                            )}
                            <ChevronDown
                              size={12}
                              className="text-gray-400 dark:text-slate-500 shrink-0 cursor-pointer"
                              onClick={e => {
                                e.stopPropagation();
                                if (openItemDrop === item.id) {
                                  setOpenItemDrop(null);
                                } else {
                                  openItemDropdownFor(item.id, e.currentTarget);
                                }
                              }}
                            />
                          </div>
                          
                          {item.productId && formatPackSize(item.packSize) && (
                            <div className="text-[10px] text-gray-400 dark:text-slate-500 leading-tight">
                              Pack: {formatPackSize(item.packSize)}
                            </div>
                          )}



                          {openItemDrop === item.id && itemDropAnchor && (
                            <AnchoredDropdown anchor={itemDropAnchor} onClose={() => setOpenItemDrop(null)} minWidth={420} maxWidth={560} maxHeight={380} className="overflow-hidden flex flex-col">
                              <div className="shrink-0 flex items-center justify-between border-b border-gray-100 dark:border-white/5">
                                <button
                                  type="button"
                                  className="flex-1 flex items-center gap-2 px-3 py-2.5 text-xs sm:text-sm text-[#f58220] dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-white/5 font-semibold text-left transition-colors cursor-pointer"
                                  onMouseDown={(e) => { 
                                    e.preventDefault(); 
                                    setAddingItemIdx(idx);
                                    setShowAddItem(true); 
                                    setOpenItemDrop(null);
                                  }}
                                >
                                  <span className="w-4 h-4 rounded-full bg-orange-100 dark:bg-orange-500/20 flex items-center justify-center text-[#f58220] font-bold text-xs leading-none">+</span>
                                  Add Item
                                </button>
                                <button
                                  type="button"
                                  className="p-2 mr-1 text-gray-400 hover:text-red-500 transition-colors shrink-0"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenItemDrop(null);
                                  }}
                                >
                                  <X size={14} />
                                </button>
                              </div>
                              <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
                                {filtProd.length === 0 ? (
                                  <div role="status" className="px-3 py-4 text-xs text-gray-400 dark:text-slate-500 text-center">{NO_MATCH_TEXT}</div>
                                ) : (
                                  filtProd.map(p => (
                                    <button
                                      key={p.id}
                                      className="w-full flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-orange-50 dark:hover:bg-white/5 text-left border-b border-gray-50 dark:border-white/5 last:border-0 transition-colors"
                                      type="button"
                                      onMouseDown={(event) => event.preventDefault()}
                                      onClick={() => selectProduct(idx, p)}
                                    >
                                      <div className="min-w-0">
                                        <div className="text-xs sm:text-sm font-medium text-gray-800 dark:text-white">
                                          {p.name}
                                          {formatPackSize(p.packSize) && (
                                            <span className="ml-1 font-normal text-gray-400 dark:text-slate-500">· {formatPackSize(p.packSize)}</span>
                                          )}
                                        </div>
                                        <div className="mt-0.5 text-[10px] text-slate-400">{p.inventorySku || p.sku || ""} · {p.currentStock ?? 0} {p.unit || "PC"} · {(p.currentStock || 0) > 0 ? "In Stock" : "Out of Stock"}</div>
                                      </div>
                                      <span className="shrink-0 text-xs sm:text-sm font-semibold text-gray-700 dark:text-slate-200">{catalogPrice(getChannelPrice(p, partyOption)).label}</span>
                                    </button>
                                  ))
                                )}
                              </div>
                            </AnchoredDropdown>
                          )}
                        </td>

                        {/* Stock suggestions never reserve or deduct inventory. */}
                        <td className="px-3 py-2.5 align-top min-w-0">
                          {item.productId ? <InvoiceLotAllocation
                            autoPrompt={user?.role === 'SUPER_ADMIN'}
                            productId={item.productId} productName={item.itemSearch} sku={products.find(p => p.id === item.productId)?.sku}
                            quantity={item.qty} unit={item.unit} price={item.rate * (1 - (item.discountPct || 0) / 100)}
                            selectedLotId={item.lotId || undefined} selections={item.lotAllocations} manualClaims={manualClaims}
                            franchiseId={partyType === 'FRANCHISE' ? undefined : batchFranchiseId} showCost={canViewCost(user)}
                            onManualApply={values => applyInvoiceLots(idx, values)}
                          /> : <span className="text-xs text-slate-400">Select a product</span>}
                        </td>

                        {/* QTY */}
                        <td className="px-2 py-2.5">
                          <input
                            type="number" min={0}
                            value={item.qty}
                            onChange={e => updateItem(idx, "qty", Number(e.target.value))}
                            className="w-full text-sm text-gray-700 dark:text-white text-center outline-none bg-transparent"
                          />
                        </td>

                        {/* UNIT */}
                        <td style={{ position: "relative", overflow: "visible" }}>
                          <button
                            type="button"
                            className="w-full flex items-center justify-center gap-1 px-2 py-2.5 text-xs text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5 cursor-pointer rounded-lg"
                            onClick={e => {
                              setUnitDropAnchor(e.currentTarget);
                              setOpenUnitDrop(v => v === item.id ? null : item.id);
                            }}
                          >
                            <span>{UNITS.find(u => u.code === item.unit)?.short ?? item.unit}</span>
                            <ChevronDown size={11} className="text-gray-400 dark:text-slate-500 shrink-0" />
                          </button>
                          {openUnitDrop === item.id && unitDropAnchor && (
                            <AnchoredDropdown anchor={unitDropAnchor} onClose={() => setOpenUnitDrop(null)} minWidth={180} maxWidth={180} maxHeight={220} className="overflow-y-auto custom-scrollbar">
                              {UNITS.map(u => (
                                <button
                                  key={u.code}
                                  className={clsx(
                                    "w-full text-left px-3 py-2 text-xs border-b border-gray-50 dark:border-white/5 last:border-0 hover:bg-orange-50 dark:hover:bg-white/5",
                                    item.unit === u.code ? "text-orange-600 dark:text-orange-400 font-semibold bg-orange-50 dark:bg-orange-500/10" : "text-gray-700 dark:text-slate-200"
                                  )}
                                  onMouseDown={() => { updateItem(idx, "unit", u.code); setOpenUnitDrop(null); }}
                                >
                                  <span className="font-medium">{u.short}</span>
                                  <span className="text-gray-400 dark:text-slate-500 ml-1">– {u.label}</span>
                                </button>
                              ))}
                            </AnchoredDropdown>
                          )}
                        </td>

                        {/* PRICE/UNIT */}
                        <td className="px-3 py-2.5">
                          <input
                            type="number" min={0}
                            value={item.rate ? displayPrice(item.rate, item.taxPct, withTax) : ""}
                            placeholder="0"
                            onChange={e => updateItem(idx, "rate", rateWithoutTax(Number(e.target.value), item.taxPct, withTax))}
                            readOnly={!!item.productId}
                            title={item.productId ? MASTER_PRICE_HINT : undefined}
                            className="w-full text-sm text-gray-700 dark:text-white text-right outline-none bg-transparent read-only:cursor-not-allowed read-only:text-gray-500 dark:read-only:text-slate-400"
                          />
                        </td>

                        {/* DISC% */}
                        <td className="px-2 py-2.5">
                          <input
                            type="number" min={0} max={100}
                            value={item.discountPct || ""}
                            placeholder="0"
                            onChange={e => updateItem(idx, "discountPct", Number(e.target.value))}
                            className="w-full text-sm text-gray-700 dark:text-white text-center outline-none bg-transparent"
                          />
                        </td>

                        {/* TAX */}
                        <td className="px-2 py-2.5">
                          <select
                            value={(item.taxLabel || "NONE").replace(/^IGST/, "GST")}
                            onChange={e => {
                              const label = e.target.value;
                              const option = GST_OPTIONS.find(o => o.label === label);
                              const val = option ? option.value : 0;
                              updateItem(idx, "taxLabel", label);
                              updateItem(idx, "taxPct", val);
                            }}
                            disabled={!!item.productId}
                            title={item.productId ? MASTER_PRICE_HINT : undefined}
                            className="w-full text-xs text-gray-700 dark:text-slate-200 outline-none bg-transparent cursor-pointer disabled:cursor-not-allowed disabled:opacity-70"
                          >
                            {/* Named like the tax line in the summary; the place of supply decides which. */}
                            {GST_OPTIONS.map((t, index) => <option key={index} value={t.label} className="dark:bg-card">{isInterState(stateOfSupply, sellerState) ? t.label.replace(/^GST/, "IGST") : t.label}</option>)}
                          </select>
                        </td>

                        {/* AMOUNT */}
                        <td className="px-3 py-2.5 text-right text-sm font-semibold text-gray-800 dark:text-white">
                          {amount > 0 ? `₹${amount.toFixed(2)}` : "—"}
                        </td>

                        {/* DELETE */}
                        <td className="pr-2">
                          <button
                            type="button"
                            onClick={() => removeRow(idx)}
                            className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 dark:hover:text-red-400 transition-opacity p-1 cursor-pointer rounded"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-2.5 border-t border-gray-100 dark:border-white/5 flex items-center justify-between bg-gray-50/40 dark:bg-white/[0.01]">
              <button
                type="button"
                onClick={addRow}
                className="flex items-center gap-1.5 text-xs font-semibold text-[#f58220] hover:text-[#e8740e] border border-orange-200 dark:border-orange-500/20 hover:border-orange-300 px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
              >
                <Plus size={14} /> Add Row
              </button>
              <span className="text-xs text-gray-500 dark:text-slate-400">Total Qty: <span className="font-bold text-gray-800 dark:text-slate-200">{totalQty}</span></span>
            </div>
          </div>

          {/* Notes + Summary */}
          <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-start gap-4 pt-4 px-4 pb-8 bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 w-full min-w-0 shadow-2xs">
            {/* Left: Terms and Conditions & Description */}
            <div className="flex-1 space-y-3 min-w-0">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowTerms(v => !v)}
                  className={clsx(
                    "flex items-center gap-1.5 px-3 py-1.5 border rounded-xl text-xs font-semibold transition-all",
                    showTerms ? "border-orange-400 bg-orange-50 dark:bg-orange-500/10 text-[#f58220]" : "border-gray-200 dark:border-white/10 text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5"
                  )}
                >
                  <AlignLeft size={14} /> Terms & Conditions
                </button>
                <button
                  type="button"
                  onClick={() => setShowDesc(v => !v)}
                  className={clsx(
                    "flex items-center gap-1.5 px-3 py-1.5 border rounded-xl text-xs font-semibold transition-all",
                    showDesc ? "border-orange-400 bg-orange-50 dark:bg-orange-500/10 text-[#f58220]" : "border-gray-200 dark:border-white/10 text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5"
                  )}
                >
                  <FileText size={14} /> Description
                </button>
              </div>

              {showTerms && (
                <div>
                  <textarea
                    value={termsText}
                    onChange={e => setTermsText(e.target.value)}
                    rows={3}
                    placeholder="Terms and conditions..."
                    className="w-full text-xs sm:text-sm text-gray-700 dark:text-white border border-gray-200 dark:border-white/10 bg-white dark:bg-[#13151f] rounded-xl px-3 py-2 outline-none resize-none focus:border-orange-400 placeholder:text-gray-400 dark:placeholder:text-slate-500"
                  />
                </div>
              )}

              {showDesc && (
                <div>
                  <textarea
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    rows={2}
                    placeholder="Description..."
                    className="w-full text-xs sm:text-sm text-gray-700 dark:text-white border border-gray-200 dark:border-white/10 bg-white dark:bg-[#13151f] rounded-xl px-3 py-2 outline-none resize-none focus:border-orange-400 placeholder:text-gray-400 dark:placeholder:text-slate-500"
                  />
                </div>
              )}

              {/* Payment Mode */}
              <div className="pt-2">
                <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1.5">Payment Mode</label>
                <select
                  value={paymentType}
                  onChange={e => setPaymentType(e.target.value as any)}
                  className="border border-gray-300 dark:border-white/10 rounded-xl px-3 py-2 text-xs sm:text-sm outline-none bg-white dark:bg-[#13151f] text-gray-800 dark:text-slate-200 focus:border-orange-400"
                >
                  <option value="CASH" className="dark:bg-card">Cash</option>
                  <option value="CREDIT" className="dark:bg-card">Credit</option>
                </select>
              </div>
            </div>

            {/* Right: Summary */}
            <div className="w-full lg:w-80 space-y-2.5 p-4 bg-gray-50/50 dark:bg-white/[0.02] rounded-xl border border-gray-100 dark:border-white/5">
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="text-gray-500 dark:text-slate-400">Subtotal</span>
                <span className="font-mono font-semibold text-gray-800 dark:text-white">₹{itemsAmount.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <span className="text-gray-500 dark:text-slate-400">Delivery Charge</span>
                <div className="flex items-center gap-1">
                  <span className="text-gray-400 text-xs">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={deliveryCharge === 0 ? "" : deliveryCharge}
                    placeholder="0"
                    onChange={e => setDeliveryCharge(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-24 text-right font-mono font-semibold text-xs border border-gray-200 dark:border-white/10 rounded-lg px-2 py-1 bg-white dark:bg-[#13151f] text-gray-800 dark:text-white outline-none focus:border-orange-400"
                  />
                </div>
              </div>
              <GstLines tax={totalTax} place={stateOfSupply} seller={sellerState} />
              {totalDisc > 0 && (
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="text-gray-500 dark:text-slate-400">Discount</span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">-₹{totalDisc.toFixed(2)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <label htmlFor="inv_roundoff" className="flex items-center gap-1.5 text-gray-500 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    id="inv_roundoff"
                    checked={roundOffEnabled}
                    onChange={e => setRoundOffEnabled(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-gray-300 accent-[#f58220]"
                  />
                  <span>Round Off</span>
                </label>
                <span className="text-gray-500 dark:text-slate-400 text-xs font-mono">{roundOff >= 0 ? "+" : ""}₹{roundOff.toFixed(2)}</span>
              </div>
              <div className="pt-2 border-t border-gray-200 dark:border-white/10 flex items-center justify-between">
                <span className="font-bold text-gray-900 dark:text-white text-sm sm:text-base">Grand Total</span>
                <span className="text-lg sm:text-xl font-bold font-mono text-[#f58220]">₹{finalTotal.toFixed(2)}</span>
              </div>
              {collectsCash && (
                <>
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <label htmlFor="inv_received" className="text-gray-500 dark:text-slate-400">Received Amount (Cash)</label>
                    <div className="flex items-center gap-1">
                      <span className="text-gray-400 text-xs">₹</span>
                      <input
                        id="inv_received"
                        type="number"
                        min="0"
                        max={payableTotal}
                        step="0.01"
                        value={receivedInput ?? payableTotal.toFixed(2)}
                        onChange={e => setReceivedInput(e.target.value)}
                        aria-invalid={receivedInvalid}
                        className={clsx("w-28 text-right font-mono font-semibold text-xs border rounded-lg px-2 py-1 bg-white dark:bg-[#13151f] text-gray-800 dark:text-white outline-none focus:border-orange-400", receivedInvalid ? "border-rose-500" : "border-gray-200 dark:border-white/10")}
                      />
                    </div>
                  </div>
                  {receivedInvalid && <p className="text-[11px] text-rose-600 dark:text-rose-400 text-right">Enter an amount between ₹0 and the grand total</p>}
                  {isFranchiseUser && <CashAccountNotice />}
                </>
              )}
              {!sourceFranchiseOrderId && !receivedInvalid && (
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="text-gray-500 dark:text-slate-400">Balance</span>
                  <span data-testid="invoice-balance" className="font-mono font-semibold text-gray-800 dark:text-white">₹{(payableTotal - receivedNow).toFixed(2)}</span>
                </div>
              )}
            </div>
          </div>

        </div>

        <p className="px-4 sm:px-6 pb-2 text-[11px] text-slate-500">Payment and fulfilment are separate. Save this invoice now, then dispatch available quantities through Delivery Challan.</p>

        <style jsx global>{`
          @media (max-width: 639px) {
            .invoice-items-table { display: block; min-width: 0 !important; width: 100%; }
            .invoice-items-table thead { display: none; }
            .invoice-items-table tbody { display: block; }
            .invoice-items-table tbody tr { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); border: 1px solid #e2e8f0; border-radius: 14px; margin: 12px; padding: 8px; gap: 4px; }
            .invoice-items-table td { display: block; min-width: 0; width: auto !important; }
            .invoice-items-table td:first-child { display: none; }
            .invoice-items-table td:nth-child(2), .invoice-items-table td:nth-child(3), .invoice-items-table td:nth-child(8) { grid-column: 1 / -1; }
            .invoice-items-table td:nth-child(4)::before { content: 'Quantity'; }
            .invoice-items-table td:nth-child(5)::before { content: 'Unit'; }
            .invoice-items-table td:nth-child(6)::before { content: 'Selling price'; }
            .invoice-items-table td:nth-child(7)::before { content: 'Discount %'; }
            .invoice-items-table td:nth-child(8)::before { content: 'GST'; }
            .invoice-items-table td:nth-child(9)::before { content: 'Amount'; }
            .invoice-items-table td::before { display: block; margin-bottom: 5px; font-size: 10px; color: #64748b; }
          }
        `}</style>
        {/* At the end of the page, so it never covers the form; the right space is for the chat button */}
        <div className="bg-white dark:bg-card border-t border-gray-200 dark:border-white/5 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between sm:justify-end gap-2.5 sm:gap-3 shrink-0 shadow-2xs w-full min-w-0">
          <button
            type="button"
            onClick={handleBack}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white border border-gray-200 dark:border-white/10 rounded-xl hover:bg-gray-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap pr-16">
            <button
              type="button"
              onClick={() => handleSave(true)}
              disabled={saving}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-gray-700 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white border border-gray-200 dark:border-white/10 rounded-xl hover:bg-gray-50 dark:hover:bg-white/5 disabled:opacity-60 transition-colors cursor-pointer"
            >
              Save Draft
            </button>

            {/* Share dropdown */}
            <div className="relative" ref={shareDropRef}>
              <div className="flex rounded-xl overflow-hidden shadow-sm border border-orange-200 dark:border-orange-500/20">
                <button
                  type="button"
                  onClick={() => setShowShareDrop(v => !v)}
                  className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#f58220] hover:bg-[#e8740e] border-r border-orange-400/50 transition-colors cursor-pointer"
                >
                  Share
                </button>
                <button
                  type="button"
                  onClick={() => setShowShareDrop(v => !v)}
                  className="px-2 py-2 text-xs sm:text-sm text-white bg-[#f58220] hover:bg-[#e8740e] transition-colors cursor-pointer"
                >
                  <ChevronDown size={14} />
                </button>
              </div>
              {showShareDrop && (
                <div className="absolute bottom-full right-0 mb-1.5 bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-xl shadow-xl text-xs w-56 z-50 p-1 animate-in zoom-in-95 duration-150">
                  <button
                    className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/5 text-gray-700 dark:text-slate-200 rounded-lg flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    disabled={saving}
                    onClick={saveAndShareWhatsApp}
                    title="Save the invoice and send the details on WhatsApp"
                  >
                    <Share2 size={13} /> Save &amp; Share (WhatsApp)
                  </button>
                  <button
                    className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/5 text-gray-700 dark:text-slate-200 rounded-lg flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    disabled={saving}
                    onClick={saveAndPrint}
                    title="Save the invoice and print / download it"
                  >
                    <Printer size={13} /> Save &amp; Print
                  </button>
                  <button
                    className="w-full px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-white/5 text-gray-700 dark:text-slate-200 rounded-lg flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    disabled={saving}
                    onClick={async () => {

                      setShowShareDrop(false);
                      // Only clear the form when the save actually succeeded.
                      const saved = await handleSave(false);
                      if (saved) openCreate();
                    }}
                  >
                    <Plus size={13} /> Save &amp; New
                  </button>
                  <div className="my-1 border-t border-gray-100 dark:border-white/5" />
                  {/* No IRP / GSP credentials are configured, so an IRN can't be issued from here. */}
                  <button
                    className="w-full px-3 py-2 text-left text-gray-400 dark:text-slate-500 rounded-lg flex items-center gap-2 cursor-not-allowed"
                    onClick={() => showToast("e-Invoice (IRN) needs the GST e-invoice portal (IRP) set up via a GSP. Not configured yet.", "info")}
                    title="Requires GST e-invoice portal (IRP) access via a GSP — not configured"
                  >
                    <FileCheck size={13} /> e-Invoice (setup needed)
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleSave(false)}
              disabled={saving}
              title="Save invoice; fulfilment is handled separately"
              className="flex items-center gap-1.5 px-5 sm:px-6 py-2 text-xs sm:text-sm font-bold text-white bg-[#f58220] hover:bg-[#e8740e] rounded-xl shadow-sm active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none transition-all cursor-pointer"
            >
              <Check size={16} /> <span>{saving ? "Saving..." : "Save"}</span>
            </button>
          </div>
        </div>

        {/* ── Add Party Modal ── */}
        <AddPartyModal
          isOpen={showAddParty}
          onClose={() => {
            setShowAddParty(false);
            setNewParty({ name: "", phone: "", email: "", gstin: "", gstType: "Unregistered/Consumer", state: "", city: "", pincode: "", billingAddress: "", shippingAddress: "", openingBalance: "", creditLimit: "" });
          }}
          partyType="customer"
          title={`ADD ${PARTY_OPTION_LABEL[partyOption].toUpperCase()}${partyOption === "WHITE_LABEL" ? " CUSTOMER" : ""}`}
          initialData={newParty.name || newParty.phone ? newParty : undefined}
          onSave={async (data) => {
            try {
              if (partyType === "DEALER") {
                const res = await dealersApi.create({
                  name: data.name,
                  phone: data.contact || data.phone,
                  email: data.email,
                  address: data.billingAddress || data.shippingAddress || data.state,
                  state: data.state || undefined,
                  gstNumber: data.gstNumber || undefined,
                  gstType: data.gstType || undefined,
                  franchiseId: selectedFranchiseId || user?.franchiseId,
                });
                const createdParty = (res as any).data?.dealer || (res as any).data;
                showToast("Dealer created successfully", "success");
                setDealers(prev => [...prev, createdParty].sort((a, b) => a.name.localeCompare(b.name)));
                selectCustomer(createdParty);
              } else {
                const res = await customersApi.create({ ...data, phone: data.contact, ...(partyOption === "WHITE_LABEL" ? { isWhiteLabel: true } : {}) });
                const createdParty = (res as any).data;
                showToast("Customer created successfully", "success");
                setCustomers(prev => [...prev, createdParty].sort((a, b) => a.name.localeCompare(b.name)));
                selectCustomer(createdParty);
              }
              setShowAddParty(false);
              setNewParty({ name: "", phone: "", email: "", gstin: "", gstType: "Unregistered/Consumer", state: "", city: "", pincode: "", billingAddress: "", shippingAddress: "", openingBalance: "", creditLimit: "" });
            } catch (e: any) {
              showToast(e?.response?.data?.error || "Failed to create party", "error");
              throw e;
            }
          }}
        />

        {/* Add Item Modal */}
        {showAddItem && (
          <div className="fixed inset-0 z-[999] bg-white dark:bg-background overflow-y-auto w-full h-full p-4">
            <AddInventoryProductForm
              isModal={true}
              onCancel={() => {
                setShowAddItem(false);
                setAddingItemIdx(null);
              }}
              onSuccess={(createdProduct) => {
                setShowAddItem(false);
                setProducts((prev) => [...prev, createdProduct].sort((a, b) => a.name.localeCompare(b.name)));
                if (addingItemIdx !== null) {
                  selectProduct(addingItemIdx, createdProduct);
                }
                setAddingItemIdx(null);
              }}
            />
          </div>
        )}

        {printDialog}

      </div>
    );
  }

  // ════════════════════════════════════════════════════════════════════════════
  // LIST VIEW — Simplified Clean UI
  // ════════════════════════════════════════════════════════════════════════════
  const fmt = (d: string) => formatDate(d + "T00:00:00");

  /** Which branch made the bill, when bills of several branches are listed together. */
  const branchLabel = (inv: any): string => {
    if (isFranchiseUser || listBranch !== "all" || inv.status === "DRAFT") return "";
    const seller = inv.order?.franchise;
    return !seller || seller.isHQ ? "Head Office" : seller.name;
  };

  const handleExportExcel = () => {
    if (filtered.length === 0) {
      showToast("No invoices to export", "error");
      return;
    }

    const columns = [
      { header: "Date", key: "formattedDate" },
      ...(listBranch === "all" && !isFranchiseUser ? [{ header: "Branch", key: "branch" }] : []),
      { header: "Invoice #", key: "invoiceNumber" },
      { header: "Customer / Party Name", key: "partyName" },
      { header: "Party Type", key: "partyType" },
      { header: "Payment Type", key: "paymentType" },
      { header: "Total Amount (₹)", key: "total", format: "currency" as const },
      { header: "Received (₹)", key: "paid", format: "currency" as const },
      { header: "Balance Due (₹)", key: "balance", format: "currency" as const },
      { header: "Status", key: "status" },
    ];

    // Same fields the on-screen table shows (the old mapping read invoiceDate /
    // invoiceNumber / balanceAmount, which don't exist on these rows, and
    // totalAmount, which is the pre-tax subtotal).
    const data = filtered.map((inv) => {
      const f = invoiceFigures(inv);
      return {
        formattedDate: inv.createdAt ? formatDate(inv.createdAt) : "—",
        branch: branchLabel(inv),
        invoiceNumber: inv.order?.invoiceNum
          ? formatERPNumber("INV", inv.order.invoiceNum, inv.createdAt)
          : (f.status === "DRAFT" ? "Draft (not numbered)" : "—"),
        partyName: getPartyDisplayName(inv.order, inv),
        partyType: inv.order?.partyType || "CUSTOMER",
        paymentType: inv.order?.paymentType === "CREDIT" ? "CREDIT" : "CASH",
        total: f.total,
        paid: f.paid,
        balance: f.balance,
        status: STATUS_STYLES[f.status]?.label || f.status,
      };
    });

    exportReportToExcel({
      filename: `Sale-Invoices_${dateFrom}_${dateTo}.xlsx`,
      sheetName: "Sale Invoices",
      title: "Sale Invoices Register",
      subtitle: `${fmt(dateFrom)} to ${fmt(dateTo)}`,
      columns,
      data,
      totals: {
        partyName: "Total",
        total: totalAmt,
        paid: receivedAmt,
        balance: balanceAmt,
      },
    });

    showToast(`Exported ${filtered.length} invoices to Excel`, "success");
  };

  // Share every existing action and its permissions between cards and table rows.
  const invoiceById = new Map(filtered.map(invoice => [invoice.id, invoice]));
  const renderInvoiceActions = (inv: any) => {
    const figs = invoiceFigures(inv);
    const isDraft = figs.status === "DRAFT";
    const balance = figs.balance;
    return (<div className="flex flex-wrap items-center justify-end gap-1">
                            {/* Quick Action: View */}
                            <button
                              onClick={(e) => { e.stopPropagation(); setViewInvoice(inv); }}
                              className="px-2 py-1 text-xs font-semibold text-[#2563eb] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 rounded-lg transition-colors cursor-pointer"
                              title="View Invoice"
                            >
                              View
                            </button>

                            {/* Quick Action: Print */}
                            <button
                              onClick={(e) => { e.stopPropagation(); handlePrint(inv); }}
                              className="px-2 py-1 text-xs font-semibold text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-white/5 rounded-lg transition-colors cursor-pointer"
                              title="Print Invoice"
                            >
                              Print
                            </button>

                            {/* Draft-only: a direct, one-click delete — the
                                3-dot menu's "Delete Invoice" already handles
                                this via handleDeleteDraft, this is just a
                                more visible shortcut for a disposable draft. */}
                            {isDraft && (
                              <button
                                onClick={(e) => { e.stopPropagation(); if (window.confirm("Delete this draft invoice? This cannot be undone.")) handleDeleteDraft(inv.id); }}
                                className="px-2 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                                title="Delete Draft"
                              >
                                Delete
                              </button>
                            )}

                            {/* 3-Dots Menu Icon (⋮) */}
                            <div className="relative inline-block text-left">
                              <button
                                data-action-btn={inv.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (openActionMenu === inv.id) {
                                    setOpenActionMenu(null);
                                    setActionMenuRect(null);
                                  } else {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const rightSpace = window.innerWidth - rect.right;
                                    const spaceBelow = window.innerHeight - rect.bottom;
                                    const openUpward = spaceBelow < 380;
                                    setActionMenuRect({
                                      top: openUpward ? rect.top : rect.bottom,
                                      right: Math.max(16, rightSpace - 24),
                                      openUpward
                                    });
                                    setOpenActionMenu(inv.id);
                                  }
                                }}
                                className={clsx(
                                  "p-1 rounded-lg transition-colors cursor-pointer",
                                  openActionMenu === inv.id
                                    ? "bg-orange-100 dark:bg-orange-500/20 text-[#f58220] dark:text-[#f58220]"
                                    : "text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
                                )}
                                title="More Actions"
                              >
                                <MoreVertical size={16} />
                              </button>

                              {/* Status-Aware Action Dropdown Card */}
                              {openActionMenu === inv.id && (
                                <div
                                  ref={actionMenuRef}
                                  style={
                                    actionMenuRect
                                      ? {
                                        position: "fixed",
                                        ...(actionMenuRect.openUpward
                                          ? { bottom: `${window.innerHeight - actionMenuRect.top + 6}px` }
                                          : { top: `${actionMenuRect.top + 6}px` }),
                                        right: `${actionMenuRect.right}px`,
                                        maxHeight: actionMenuRect.openUpward
                                          ? `${Math.max(200, actionMenuRect.top - 16)}px`
                                          : `${Math.max(200, window.innerHeight - actionMenuRect.top - 16)}px`,
                                        zIndex: 999999,
                                      }
                                      : {
                                        position: "absolute",
                                        right: 0,
                                        top: "100%",
                                        zIndex: 999999,
                                      }
                                  }
                                  className="w-60 bg-white dark:bg-[#181b2a] border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl shadow-slate-400/20 dark:shadow-none p-2 animate-in fade-in zoom-in-95 text-left select-none overflow-y-auto custom-scrollbar"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {/* Group 1: General Actions */}
                                  <div className="space-y-0.5">
                                    <button
                                      onClick={() => { setOpenActionMenu(null); setViewInvoice(inv); }}
                                      className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
                                    >
                                      <Eye size={14} className="text-slate-400" />
                                      <span>View Invoice</span>
                                    </button>

                                    {/* Every invoice except a cancelled one can be edited. */}
                                    <button
                                      disabled={figs.status === "CANCELLED"}
                                      title={figs.status === "CANCELLED" ? "A cancelled invoice cannot be edited" : undefined}
                                      onClick={() => {
                                        setOpenActionMenu(null);
                                        if (isDraft) loadDraft(inv);
                                        else setEditingInvoiceId(inv.id);
                                      }}
                                      className={clsx(
                                        "w-full text-left px-3 py-2 text-xs font-medium rounded-xl flex items-center gap-2.5 transition-colors",
                                        figs.status === "CANCELLED"
                                          ? "opacity-40 cursor-not-allowed text-slate-400"
                                          : "text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                                      )}
                                    >
                                      <Pencil size={14} className="text-slate-400" />
                                      <span>Edit Invoice</span>
                                    </button>

                                    {/* Receive Payment (Prominent when balance > 0) */}
                                    <button
                                      disabled={balance <= 0 || inv.status === "PAID" || inv.status === "CANCELLED"}
                                      onClick={() => {
                                        setOpenActionMenu(null);
                                        setPaymentModalInv(inv);
                                        setPaymentAmount(balance);
                                        setPaymentMode("CASH");
                                        setPaymentDate(new Date().toISOString().split("T")[0]);
                                        setPaymentNote("");
                                      }}
                                      className={clsx(
                                        "w-full text-left px-3 py-2 text-xs font-semibold rounded-xl flex items-center justify-between transition-all",
                                        balance > 0 && inv.status !== "CANCELLED"
                                          ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100/80 cursor-pointer"
                                          : "opacity-40 cursor-not-allowed text-slate-400"
                                      )}
                                    >
                                      <div className="flex items-center gap-2.5">
                                        <CreditCard size={14} className={balance > 0 && inv.status !== "CANCELLED" ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"} />
                                        <span>Receive Payment</span>
                                      </div>
                                      {balance > 0 && inv.status !== "CANCELLED" && (
                                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-200/60 dark:bg-emerald-500/30 text-emerald-800 dark:text-emerald-300">
                                          Due ₹{balance.toFixed(0)}
                                        </span>
                                      )}
                                    </button>

                                    <button
                                      disabled={inv.status === "CANCELLED"}
                                      onClick={() => {
                                        setOpenActionMenu(null);
                                        showToast("E-Invoice API integration is not configured in HQ settings", "info");
                                      }}
                                      className={clsx(
                                        "w-full text-left px-3 py-2 text-xs font-medium rounded-xl flex items-center gap-2.5 transition-colors",
                                        inv.status === "CANCELLED"
                                          ? "opacity-40 cursor-not-allowed text-slate-400"
                                          : "text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                                      )}
                                    >
                                      <FileCheck size={14} className="text-slate-400" />
                                      <span>Generate E-Invoice</span>
                                    </button>

                                    <button
                                      disabled={inv.status === "CANCELLED"}
                                      onClick={() => {
                                        setOpenActionMenu(null);
                                        router.push(`/sales/delivery-challan?sourceInvoiceId=${inv.order?.id || inv.orderId}`);
                                      }}
                                      className={clsx(
                                        "w-full text-left px-3 py-2 text-xs font-medium rounded-xl flex items-center gap-2.5 transition-colors",
                                        inv.status === "CANCELLED"
                                          ? "opacity-40 cursor-not-allowed text-slate-400"
                                          : "text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                                      )}
                                    >
                                      <Truck size={14} className="text-slate-400" />
                                      <span>Delivery Challan</span>
                                    </button>

                                    <button
                                      disabled={inv.status === "CANCELLED" || isDraft}
                                      title={isDraft ? "Save the invoice before creating a return" : undefined}
                                      onClick={() => {
                                        setOpenActionMenu(null);
                                        // The Returns page reads ?orderId / ?invoiceNum (it never read sourceInvoiceId).
                                        const oid = inv.order?.id || inv.orderId;
                                        const num = inv.order?.invoiceNum;
                                        router.push(`/sales/returns?${oid ? `orderId=${encodeURIComponent(oid)}` : ""}${num ? `${oid ? "&" : ""}invoiceNum=${encodeURIComponent(num)}` : ""}`);
                                      }}
                                      className={clsx(
                                        "w-full text-left px-3 py-2 text-xs font-medium rounded-xl flex items-center gap-2.5 transition-colors",
                                        inv.status === "CANCELLED" || isDraft
                                          ? "opacity-40 cursor-not-allowed text-slate-400"
                                          : "text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                                      )}
                                    >
                                      <RotateCcw size={14} className="text-slate-400" />
                                      <span>Create Sales Return</span>
                                    </button>

                                    <button
                                      onClick={() => {
                                        setOpenActionMenu(null);
                                        if (isDraft) loadDraft(inv); else duplicateInvoice(inv);
                                      }}
                                      className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
                                    >
                                      <Copy size={14} className="text-slate-400" />
                                      <span>Duplicate Invoice</span>
                                    </button>

                                    <button
                                      onClick={() => { setOpenActionMenu(null); handlePrint(inv); }}
                                      className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
                                    >
                                      <FileSpreadsheet size={14} className="text-slate-400" />
                                      <span>Open PDF</span>
                                    </button>

                                    <button
                                      onClick={() => { setOpenActionMenu(null); setViewInvoice(inv); }}
                                      className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
                                    >
                                      <Eye size={14} className="text-slate-400" />
                                      <span>Preview</span>
                                    </button>

                                    <button
                                      onClick={() => { setOpenActionMenu(null); handlePrint(inv); }}
                                      className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
                                    >
                                      <Printer size={14} className="text-slate-400" />
                                      <span>Print</span>
                                    </button>
                                  </div>

                                  <div className="my-1.5 border-t border-slate-100 dark:border-white/5" />

                                  {/* Group 2: Critical Actions (Cancel / Delete) */}
                                  <div className="space-y-0.5">
                                    <button
                                      disabled={inv.status === "CANCELLED"}
                                      onClick={() => {
                                        setOpenActionMenu(null);
                                        setCancellingInv(inv);
                                      }}
                                      className={clsx(
                                        "w-full text-left px-3 py-2 text-xs font-semibold rounded-xl flex items-center gap-2.5 transition-colors",
                                        inv.status === "CANCELLED"
                                          ? "opacity-40 cursor-not-allowed text-slate-400"
                                          : "text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                                      )}
                                    >
                                      <Slash size={14} className={inv.status === "CANCELLED" ? "text-slate-400" : "text-rose-500"} />
                                      <span>Cancel Invoice</span>
                                    </button>

                                    {/* Only unsaved drafts can be deleted; posted tax invoices are
                                        kept for the audit trail / GST returns and must be cancelled. */}
                                    <button
                                      disabled={!isDraft}
                                      title={isDraft ? "Delete this draft" : "Posted invoices can't be deleted (audit / GST record). Use Cancel Invoice."}
                                      onClick={() => {
                                        setOpenActionMenu(null);
                                        if (isDraft && window.confirm("Delete this draft invoice? This cannot be undone.")) {
                                          handleDeleteDraft(inv.id);
                                        }
                                      }}
                                      className={clsx(
                                        "w-full text-left px-3 py-2 text-xs font-semibold rounded-xl flex items-center gap-2.5 transition-colors",
                                        isDraft
                                          ? "text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                                          : "opacity-40 cursor-not-allowed text-slate-400"
                                      )}
                                    >
                                      <Trash2 size={14} className={isDraft ? "text-rose-500" : "text-slate-400"} />
                                      <span>{isDraft ? "Delete Draft" : "Delete (drafts only)"}</span>
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>);
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-background text-gray-800 dark:text-slate-100 w-full min-w-0">

      {/* ── Page Header Toolbar ── */}
      <div className="bg-white dark:bg-card border-b border-gray-200 dark:border-white/5 px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs w-full min-w-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 bg-orange-50 dark:bg-orange-500/10 text-[#f58220] rounded-xl shrink-0">
            <Receipt className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white tracking-tight truncate">
              Sale Invoices
            </h1>
            <p className="text-xs text-gray-500 dark:text-slate-400 font-medium truncate">
              Create, track, and manage GST sale invoices
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleExportExcel}
            className="flex items-center justify-center gap-1.5 border border-gray-200 dark:border-white/10 bg-white dark:bg-card text-gray-700 dark:text-slate-200 text-xs sm:text-sm font-semibold px-3.5 py-2.5 rounded-xl shadow-2xs hover:bg-gray-50 dark:hover:bg-white/5 transition-all whitespace-nowrap active:scale-95 shrink-0 cursor-pointer"
            title="Excel Report"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Excel Report</span>
          </button>
          {user?.role === "SUPER_ADMIN" && (
            <button
              onClick={() => setShowImport(true)}
              className="flex items-center justify-center gap-1.5 border border-gray-200 dark:border-white/10 bg-white dark:bg-card text-gray-700 dark:text-slate-200 text-xs sm:text-sm font-semibold px-3.5 py-2.5 rounded-xl shadow-2xs hover:bg-gray-50 dark:hover:bg-white/5 transition-all whitespace-nowrap active:scale-95 shrink-0 cursor-pointer"
            >
              <Upload className="h-4 w-4 text-[#f58220] shrink-0" />
              <span>Import</span>
            </button>
          )}
          <button
            onClick={openCreate}
            className="flex items-center justify-center gap-1.5 bg-[#f58220] hover:bg-[#e8740e] text-white text-xs sm:text-sm font-semibold px-4 py-2.5 rounded-xl shadow-sm transition-all whitespace-nowrap active:scale-95 shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4 shrink-0" /> <span>New Invoice</span>
          </button>
        </div>
      </div>

      {showImport && <BulkImportModal spec={SALES_INVOICE_IMPORT} onClose={() => setShowImport(false)} onImported={fetchData} />}

      <div className="p-3 sm:p-4 md:p-6 space-y-4 sm:space-y-5 w-full min-w-0">

        {/* ── Summary Strip ── */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4 w-full min-w-0">
          {[
            { label: "Total Sales",   value: `₹${totalAmt.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,     color: "text-gray-700 dark:text-slate-200",    dot: "bg-gray-400" },
            { label: "Received",      value: `₹${receivedAmt.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,  color: "text-emerald-600 dark:text-emerald-400", dot: "bg-emerald-500" },
            { label: "Balance Due",   value: `₹${balanceAmt.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,   color: "text-rose-600 dark:text-rose-400",    dot: "bg-rose-500" },
          ].map(s => (
            <div key={s.label} className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 p-3.5 sm:p-4 flex items-center gap-2.5 sm:gap-3 min-w-0 shadow-2xs">
              <div className={clsx("w-2.5 h-2.5 rounded-full shrink-0", s.dot)} />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] sm:text-xs text-gray-500 dark:text-slate-400 font-medium truncate">{s.label}</p>
                <p className={clsx("text-base sm:text-xl font-bold truncate", s.color)}>{s.value}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Filters Row ── */}
        <div className="flex flex-wrap items-center gap-3 w-full min-w-0">
          <div className="relative flex-1 min-w-[200px] sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-slate-500" />
            <input aria-label="Search invoice or customer"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search invoice or customer..."
              className="w-full pl-9 pr-8 py-2 border border-gray-200 dark:border-white/10 rounded-xl text-xs sm:text-sm outline-none focus:border-[#f58220] bg-white dark:bg-[#13151f] text-gray-800 dark:text-white placeholder:text-gray-400 dark:placeholder:text-slate-500"
            />
            {search && (
              <X
                size={14}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                onClick={() => setSearch("")}
              />
            )}
          </div>

          {!isFranchiseUser && (
            <select
              aria-label="Branch"
              value={listBranch}
              onChange={e => setListBranch(e.target.value)}
              className="text-xs font-semibold border border-gray-200 dark:border-white/10 rounded-xl px-3 py-2 outline-none bg-white dark:bg-[#13151f] text-gray-700 dark:text-slate-200"
            >
              <option value="hq" className="dark:bg-card">Head Office</option>
              {franchises.filter((f: any) => !f.isHQ).map((f: any) => (
                <option key={f.id} value={f.id} className="dark:bg-card">{f.name}</option>
              ))}
              <option value="all" className="dark:bg-card">All branches</option>
            </select>
          )}

          <InvoiceViewSwitcher view={listView} onChange={value => { setListView(value); setOpenActionMenu(null); setActionMenuRect(null); }} />

          <div className="flex w-full items-center gap-2 flex-wrap justify-between min-w-0">
            <div className="flex items-center border border-gray-200 dark:border-white/10 rounded-xl overflow-x-auto max-w-full custom-scrollbar p-0.5 bg-white dark:bg-card shrink-0">
              {STATUS_FILTERS.map(({ value: s, label }) => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={clsx(
                    "px-3 py-1.5 sm:py-2 text-xs font-medium transition-colors rounded-lg whitespace-nowrap shrink-0",
                    statusFilter === s ? "bg-[#f58220] text-white shadow-2xs" : "text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 border border-gray-200 dark:border-white/10 rounded-xl px-2.5 sm:px-3 py-1.5 sm:py-2 bg-white dark:bg-card text-xs sm:text-sm text-gray-700 dark:text-slate-200 relative shrink-0">
              <div className="flex items-center gap-1 cursor-pointer hover:text-gray-900 dark:hover:text-white" onClick={() => setShowFromCal(v => !v)}>
                <Calendar className="h-3.5 w-3.5 text-gray-400 dark:text-slate-500 shrink-0" />
                <span className="font-medium">{fmt(dateFrom)}</span>
              </div>
              {showFromCal && (
                <div className="absolute top-full left-0 mt-1.5 z-50" ref={fromCalRef}>
                  <MiniCalendar value={dateFrom} onChange={setDateFrom} onClose={() => setShowFromCal(false)} />
                </div>
              )}
              <span className="text-gray-300 dark:text-slate-600 px-0.5">to</span>
              <div className="flex items-center gap-1 cursor-pointer hover:text-gray-900 dark:hover:text-white" onClick={() => setShowToCal(v => !v)}>
                <span className="font-medium">{fmt(dateTo)}</span>
                <Calendar className="h-3.5 w-3.5 text-gray-400 dark:text-slate-500 shrink-0" />
              </div>
              {showToCal && (
                <div className="absolute top-full right-0 mt-1.5 z-50" ref={toCalRef}>
                  <MiniCalendar value={dateTo} onChange={setDateTo} onClose={() => setShowToCal(false)} />
                </div>
              )}
            </div>

            <button
              onClick={fetchData}
              className="p-2 sm:p-2.5 text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/5 rounded-xl border border-gray-200 dark:border-white/10 transition-colors cursor-pointer shrink-0"
              title="Refresh"
              aria-label="Refresh Invoices"
            >
              <RefreshCw className={clsx("h-4 w-4", loading && "animate-spin")} />
            </button>
          </div>
        </div>

        <LoadErrorNotice failed={failedLoads} onRetry={fetchData} retrying={loading} />

        {/* ── Empty State ── */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2">
            <RefreshCw className="h-8 w-8 animate-spin text-[#f58220] opacity-70" />
            <p className="text-xs text-gray-500 dark:text-slate-400">Loading invoices...</p>
          </div>
        ) : filtered.length === 0 && loadFailed(failedLoads, "Invoices") ? (
          <div className="bg-white dark:bg-card border border-gray-200 dark:border-white/5 rounded-xl p-12 text-center text-sm text-gray-500 dark:text-slate-400">
            Invoices are unavailable right now. Use Retry above.
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white dark:bg-card border border-gray-200 dark:border-white/5 rounded-xl p-8 sm:p-12 flex flex-col items-center justify-center text-center space-y-4 shadow-2xs w-full min-w-0">
            <div className="w-14 h-14 sm:w-16 sm:h-16 bg-orange-50 dark:bg-orange-500/10 rounded-2xl flex items-center justify-center">
              <Receipt className="h-7 w-7 sm:h-8 sm:w-8 text-[#f58220]" />
            </div>
            <div className="max-w-md">
              <p className="text-gray-900 dark:text-white font-bold text-base sm:text-lg">No Invoices Found</p>
              <p className="text-gray-500 dark:text-slate-400 text-xs sm:text-sm mt-1">
                {search || statusFilter !== "ALL"
                  ? "No sale invoices match your search or filter criteria."
                  : "Create an invoice to start billing your customers."}
              </p>
            </div>
            <button
              onClick={openCreate}
              className="flex items-center gap-1.5 bg-[#f58220] hover:bg-[#e8740e] text-white text-xs sm:text-sm font-semibold px-4 py-2.5 rounded-xl shadow-sm transition-all cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Create Invoice
            </button>
          </div>
        ) : listView === "card" ? (
          <InvoiceCards items={filtered.map(inv => {
            const figures = invoiceFigures(inv);
            const status = STATUS_STYLES[figures.status] || STATUS_STYLES.DRAFT;
            return { id: inv.id, number: inv.order?.invoiceNum ? formatERPNumber("INV", inv.order.invoiceNum, inv.createdAt) : inv.status === "DRAFT" ? "Not yet numbered" : "Lite Sale",
              branch: branchLabel(inv), date: formatDate(inv.createdAt), partyName: getPartyDisplayName(inv.order, inv), partyType: inv.order?.partyType || (inv.order?.customerId ? "CUSTOMER" : inv.order?.franchiseId ? "FRANCHISE" : "CUSTOMER"),
              paymentType: inv.order?.paymentType === "CREDIT" ? "Credit" : "Cash", total: figures.total, balance: figures.balance, status: status.label, statusClassName: clsx(status.color, status.bg, status.border) };
          })} onOpen={id => { const inv = invoiceById.get(id); if (inv) { if (inv.status === "DRAFT") loadDraft(inv); else setViewInvoice(inv); } }} renderActions={id => renderInvoiceActions(invoiceById.get(id))} />
        ) : (
          /* ── Table ── */
          <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 overflow-hidden shadow-2xs w-full min-w-0">
            <div className="overflow-x-auto custom-scrollbar w-full max-w-full">
              <table className="w-full table-fixed text-xs min-w-[960px]">
                <colgroup>
                  {[9, 12, 18, 10, 8, 9, 9, 9, 16].map((width, index) => <col key={index} style={{ width: width + '%' }} />)}
                </colgroup>
                <thead>
                  <tr className="bg-gray-50/75 dark:bg-white/[0.02] text-gray-500 dark:text-slate-400 text-[10px] font-semibold border-b border-gray-200 dark:border-white/5 uppercase tracking-wide">
                    <th className="text-left px-2.5 py-3">Date</th>
                    <th className="text-left px-2.5 py-3">Invoice No</th>
                    <th className="text-left px-2.5 py-3">Party Name</th>
                    <th className="text-left px-2.5 py-3">Transaction</th>
                    <th className="text-left px-2.5 py-3">Payment Type</th>
                    <th className="text-right px-2.5 py-3">Amount</th>
                    <th className="text-right px-2.5 py-3">Balance</th>
                    <th className="text-center px-2.5 py-3">Status</th>
                    <th className="sticky right-0 z-20 bg-gray-50 px-2.5 py-3 text-right dark:bg-card">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-white/5">
                  {filtered.map((inv) => {
                    const figs     = invoiceFigures(inv);
                    const isDraft  = figs.status === "DRAFT";
                    const balance  = figs.balance;
                    const style = STATUS_STYLES[figs.status] || STATUS_STYLES.DRAFT;
                    return (
                      <tr
                        key={inv.id}
                        className={clsx(
                          "transition-colors",
                          isDraft ? "hover:bg-orange-50/50 dark:hover:bg-orange-500/10 cursor-pointer bg-orange-50/30 dark:bg-orange-500/5" : "hover:bg-orange-50/20 dark:hover:bg-white/[0.02]"
                        )}
                        onClick={() => {
                          if (isDraft) loadDraft(inv);
                        }}
                      >
                        <td className="px-2.5 py-3 text-xs text-gray-600 dark:text-slate-400 whitespace-nowrap">
                          {formatDate(inv.createdAt)}
                          {branchLabel(inv) && <p className="mt-1 whitespace-normal font-semibold text-gray-800 dark:text-slate-200">{branchLabel(inv)}</p>}
                        </td>
                        <td className="px-2.5 py-3 font-mono font-bold text-orange-600 dark:text-orange-400 text-xs break-all">
                          {inv.order?.invoiceNum
                            ? formatERPNumber("INV", inv.order.invoiceNum, inv.createdAt)
                            : (inv.status === "DRAFT" ? "Not yet numbered" : "Lite Sale")}
                        </td>
                        <td className="px-2.5 py-3">
                          <div className="flex flex-col items-start gap-1 min-w-0 w-full">
                            <span className="font-semibold text-gray-900 dark:text-white text-xs line-clamp-2 break-words w-full" title={getPartyDisplayName(inv.order, inv)}>
                              {getPartyDisplayName(inv.order, inv)}
                            </span>
                            {!isDraft && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-slate-300 border border-gray-200 dark:border-white/10">
                                {invoicePartyLabel(inv.order)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-2.5 py-3 text-xs font-medium text-gray-700 dark:text-slate-300 whitespace-nowrap">
                          Sale
                        </td>
                        <td className="px-2.5 py-3 text-xs text-gray-600 dark:text-slate-400 whitespace-nowrap">
                          {inv.order?.paymentType === "CREDIT" ? "Credit" : "Cash"}
                        </td>
                        <td className="px-2.5 py-3 text-right font-bold font-mono text-gray-900 dark:text-white text-xs break-words">
                          ₹{(inv.finalAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-2.5 py-3 text-right font-bold font-mono text-xs break-words">
                          {balance > 0 ? (
                            <span className="text-rose-600 dark:text-rose-400">₹{balance.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                          ) : (
                            <span className="text-gray-400 dark:text-slate-500">—</span>
                          )}
                        </td>
                        <td className="px-2.5 py-3 text-center">
                          <span className={clsx("inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border max-w-full", style.color, style.bg, style.border)}>
                            {style.label}
                          </span>
                        </td>
                        <td className={clsx("sticky right-0 bg-white px-2.5 py-3 text-right shadow-[-4px_0_8px_-6px_rgba(0,0,0,0.2)] dark:bg-card", openActionMenu === inv.id ? "z-30" : "z-10")}>
                          {renderInvoiceActions(inv)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {printDialog}

        {/* ── Receive Payment Modal ── */}
        {paymentModalInv && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-[999999] p-4">
            <div className="bg-white dark:bg-[#181b2a] border border-gray-200 dark:border-white/10 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/5 pb-3">
                <div>
                  <h3 className="font-bold text-base text-gray-900 dark:text-white">Receive Payment</h3>
                  <p className="text-xs text-gray-500 dark:text-slate-400">Record payment against invoice balance</p>
                </div>
                <button
                  onClick={() => setPaymentModalInv(null)}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-white p-1 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Summary Box */}
              <div className="bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 rounded-xl p-3.5 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Invoice No:</span>
                  <span className="font-mono font-bold text-orange-600 dark:text-orange-400">
                    {paymentModalInv.order?.invoiceNum
                      ? formatERPNumber("INV", paymentModalInv.order.invoiceNum, paymentModalInv.createdAt)
                      : "Sale Invoice"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Customer:</span>
                  <span className="font-semibold text-slate-800 dark:text-white">
                    {paymentModalInv.order?.customer?.name || paymentModalInv.customerName || "Walk-In Customer"}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-200/50 dark:border-white/5">
                  <span className="text-slate-500 dark:text-slate-400">Invoice Total:</span>
                  <span className="font-mono font-semibold text-slate-800 dark:text-white">
                    ₹{(paymentModalInv.finalAmount || 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Outstanding Balance:</span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                    ₹{invoiceOutstanding(paymentModalInv).toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Input Fields */}
              <div className="space-y-3.5 text-xs sm:text-sm">
                <div>
                  <label className="block font-semibold text-gray-700 dark:text-slate-300 mb-1">Payment Amount (₹)</label>
                  <input
                    type="number"
                    min={0.01}
                    max={invoiceOutstanding(paymentModalInv)}
                    step="0.01"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-xl outline-none focus:border-orange-500 bg-white dark:bg-[#13151f] text-gray-900 dark:text-white font-mono font-semibold"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-gray-700 dark:text-slate-300 mb-1">Payment Mode</label>
                    <select
                      value={paymentMode}
                      onChange={(e) => setPaymentMode(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-xl outline-none focus:border-orange-500 bg-white dark:bg-[#13151f] text-gray-900 dark:text-white"
                    >
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI / Online</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="CHEQUE">Cheque</option>
                      <option value="CARD">Card</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-gray-700 dark:text-slate-300 mb-1">Account</label>
                    <select
                      value={paymentAccountId}
                      onChange={(e) => setPaymentAccountId(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-xl outline-none focus:border-orange-500 bg-white dark:bg-[#13151f] text-gray-900 dark:text-white"
                    >
                      {accounts.length === 0 ? (
                        <option value="">Default Cash Account</option>
                      ) : (
                        accounts.map(acc => (
                          <option key={acc.id} value={acc.id}>{acc.name} ({acc.type})</option>
                        ))
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 dark:text-slate-300 mb-1">Payment Date</label>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-xl outline-none focus:border-orange-500 bg-white dark:bg-[#13151f] text-gray-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 dark:text-slate-300 mb-1">Notes / Transaction Reference</label>
                  <input
                    type="text"
                    placeholder="e.g. UPI Ref 9482710482"
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 dark:border-white/10 rounded-xl outline-none focus:border-orange-500 bg-white dark:bg-[#13151f] text-gray-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  onClick={() => setPaymentModalInv(null)}
                  className="px-4 py-2 border border-gray-200 dark:border-white/10 rounded-xl text-xs sm:text-sm font-semibold text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  disabled={submittingPayment || paymentAmount <= 0 || paymentAmount > invoiceOutstanding(paymentModalInv)}
                  onClick={handleConfirmReceivePayment}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50 flex items-center gap-1.5"
                >
                  {submittingPayment ? "Recording..." : "Record Payment"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Cancel Confirmation Modal ── */}
        {cancellingInv && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-[999999] p-4">
            <div className="bg-white dark:bg-[#181b2a] border border-gray-200 dark:border-white/10 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
              <div className="flex items-center justify-between border-b border-gray-100 dark:border-white/5 pb-3">
                <h3 className="font-bold text-base text-gray-900 dark:text-white">Cancel Sale Invoice</h3>
                <button onClick={() => setCancellingInv(null)} className="text-gray-400 hover:text-gray-600 dark:hover:text-white p-1">
                  <X size={18} />
                </button>
              </div>
              <p className="text-xs sm:text-sm text-gray-600 dark:text-slate-300">
                Are you sure you want to cancel invoice <strong className="text-orange-600">{cancellingInv.order?.invoiceNum ? formatERPNumber("INV", cancellingInv.order.invoiceNum, cancellingInv.createdAt) : cancellingInv.id}</strong>?
                This action preserves the transaction history but marks the invoice and linked sales order as CANCELLED.
              </p>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  onClick={() => setCancellingInv(null)}
                  className="px-4 py-2 border border-gray-200 dark:border-white/10 rounded-xl text-xs sm:text-sm font-semibold text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
                >
                  Close
                </button>
                <button
                  disabled={submittingCancel}
                  onClick={handleConfirmCancelInvoice}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  {submittingCancel ? "Cancelling..." : "Confirm Cancellation"}
                </button>
              </div>
            </div>
          </div>
        )}
        {editInvoiceModal}
      </div>
    </div>
  );
}
