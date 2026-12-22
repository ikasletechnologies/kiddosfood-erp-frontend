"use client";

import { basePartyType, PartyOption, partyInOption, usePartyOption } from "@/lib/party-options";
import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  Plus, Minus, Trash2, Search, CreditCard, Banknote, QrCode,
  User, X, Percent, ShoppingBag, ArrowRight, Tag,
  Building2, Store, Printer, History, RefreshCw, Scan, Barcode, RotateCcw,
  CheckCircle2, AlertCircle, FileText, Loader2, ArrowUpRight
} from "lucide-react";
import { clsx } from "clsx";
import { customersApi, franchiseApi, accountsApi, posApi, salesApi, franchiseOrdersApi, dealersApi, settingsApi } from "@/lib/api";
import QuickPartyModal, { type QuickPartyData } from "@/components/modules/pos/QuickPartyModal";
import { buildReceiptHtml, changeFor, printReceiptHtml, type ReceiptSeller } from "@/lib/pos-receipt";
import api from "@/lib/api/base";
import { toast } from "react-hot-toast";
import { formatDate } from "@/lib/utils";
import { Modal } from "@/components/ui/Modal";
import { useAuth } from "@/context/AuthContext";
import { canViewCost, signedMoney, toneOf, useProfitEstimate } from "@/lib/profit-estimate";
import { LineProfit, LossWarning, ProfitSummaryPanel } from "@/components/sales/ProfitEstimate";
import LotSelector, { LotLineControl } from "@/components/sales/LotSelector";
import { catalogPrice, LotAllocation, SaleLot } from "@/lib/lot-pricing";
import SearchAutocomplete from "@/components/ui/SearchAutocomplete";
import LoadErrorNotice from "@/components/ui/LoadErrorNotice";
import { trackLoad } from "@/lib/load-sources";
import { dedupeById, matchesSearch, searchParam, SEARCH_DEBOUNCE_MS } from "@/lib/search";

// ── Party types ────────────────────────────────────────────────────────────────

type PartyType = "CUSTOMER" | "DEALER" | "FRANCHISE";

const PARTY_TABS: { type: PartyOption; label: string; icon: any }[] = [
  { type: "CUSTOMER",  label: "Customer",  icon: User      },
  { type: "DEALER",    label: "Dealer",    icon: Store     },
  { type: "WHITE_LABEL", label: "White Label", icon: User  },
];

const BRAND_ORANGE = "#f58220";

// ── Cart item ──────────────────────────────────────────────────────────────────

interface CartItem {
  id: string;
  name: string;
  sku?: string | null; // variant SKU, carried for display/receipt
  price: number;
  quantity: number;
  taxPercent: number;
  stock: number | null;
  // ₹ per unit. Starts as the item master's Customer Retail Discount; once
  // the cashier edits it (inline DISCOUNT cell or F3) `discountEdited` is set
  // and the value is sent to checkout as a per-line override.
  itemDiscount: number;
  discountEdited?: boolean;
  // Lot lines (Set Price): `id` is "<productId>::<lotId>" so one product can
  // sit on several lines; productId is the real product, and the line is
  // charged the lot's price and deducted from that lot. Absent = standard line.
  productId?: string;
  lotId?: string | null;
  lotNumber?: string | null;
}

// The product a cart line sells (lot lines carry it separately from their id).
const productIdOf = (i: CartItem) => i.productId || i.id;

// ── Receipt data ───────────────────────────────────────────────────────────────

interface ReceiptData {
  orderId: string;
  invoiceNum: string;
  party: any;
  partyType: PartyType;
  items: CartItem[];
  subtotal: number;
  gst: number;
  discount: number;
  deliveryCharge: number;
  total: number;
  paymentMode: string;
  // true when this was a Franchise Counter Billing order — billed to the
  // franchise's credit ledger, not an actual payment. The receipt/print UI
  // must not claim "Payment Successful" for these (see BUG 2).
  isCredit: boolean;
  // Customer/Dealer credit sale from "Other/Credit Payments" — partially or
  // wholly unpaid; balanceDue is what's left outstanding on the invoice.
  creditSale: boolean;
  paidNow: number;
  balanceDue: number;
  // What the customer handed over (more than the total = change given).
  tendered: number;
  timestamp: Date;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

const quickCash = "flex-1 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-xs font-bold text-gray-700 dark:text-slate-200 hover:border-blue-400 disabled:opacity-40 transition-colors";

const fmt = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const UNIT_LABEL: Record<string, string> = { KG: "kg", G: "g", L: "L", ML: "ml", PCS: "pcs", PC: "pc" };
const formatPackSize = (p?: { qty: number; unit: string } | null) =>
  p ? `${p.qty % 1 === 0 ? p.qty : p.qty.toFixed(2)}${UNIT_LABEL[p.unit] || p.unit.toLowerCase()}` : null;

export default function POSPage() {
  const router = useRouter();

  // Party
  const [partyType, setPartyType]         = useState<PartyType>("CUSTOMER");
  const [partySearch, setPartySearch]     = useState("");
  const [partyResults, setPartyResults]   = useState<any[]>([]);
  const [selectedParty, setSelectedParty] = useState<any>(null);
  // The tab shown and priced: adds White Label to partyType.
  const [partyOption, setPickedOption] = usePartyOption(partyType, selectedParty);
  const [showPartyDrop, setShowPartyDrop] = useState(false);
  const [partyLoading, setPartyLoading] = useState(false);
  // Quick-add Customer/Dealer from the party search box
  const [showAddParty, setShowAddParty]   = useState(false);
  const [addPartySeed, setAddPartySeed]   = useState<any>(undefined);

  // Products
  const [products, setProducts]           = useState<any[]>([]);
  const [categories, setCategories]       = useState<string[]>(["All"]);
  const [activeCategory, setActiveCat]    = useState("All");
  const [search, setSearch]               = useState("");
  const [productsLoading, setProdsLoad]   = useState(true);

  // Cart
  const [cart, setCart]                   = useState<CartItem[]>([]);
  const [discount, setDiscount]           = useState("");
  const [typedPaid, setTypedPaid]         = useState("");
  // "Exact" follows the bill total, so adding an item later never leaves a
  // stale smaller amount behind.
  const [paidExact, setPaidExact]         = useState(false);
  const setPaidAmount = (v: string) => { setPaidExact(false); setTypedPaid(v); };

  // Payment
  const [payMode, setPayMode]             = useState<"CASH" | "UPI" | "CARD">("CASH");
  const [accounts, setAccounts]           = useState<any[]>([]);
  const [accountId, setAccountId]         = useState("");
  const [accountOpen, setAccountOpen]     = useState(false);
  const [showAddAccountModal, setShowAddAccountModal] = useState(false);
  // Other/Credit Payments [Ctrl+M]
  const [showCreditModal, setShowCreditModal] = useState(false);
  const [creditPaidNow, setCreditPaidNow]     = useState("");
  const [newAccName, setNewAccName]       = useState("");
  const [newAccType, setNewAccType]       = useState<"CASH" | "BANK" | "UPI">("CASH");
  const [newAccBalance, setNewAccBalance] = useState("");
  const [creatingAccount, setCreatingAccount] = useState(false);

  // Return Product Modal state
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnSearchQuery, setReturnSearchQuery] = useState("");
  const [returnSearching, setReturnSearching] = useState(false);
  const [returnSearchResults, setReturnSearchResults] = useState<any[]>([]);
  const [selectedReturnInvoice, setSelectedReturnInvoice] = useState<any>(null);
  const [returnSearchError, setReturnSearchError] = useState("");
  const [returnSearchFailed, setReturnSearchFailed] = useState<string[]>([]);
  const returnSearchDebounceRef = useRef<NodeJS.Timeout | null>(null);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccName.trim()) {
      toast.error("Please enter account name");
      return;
    }
    setCreatingAccount(true);
    try {
      const res = await accountsApi.create({
        name: newAccName.trim(),
        type: newAccType,
        balance: newAccBalance ? Number(newAccBalance) : 0,
      });
      toast.success("Account created successfully");
      setShowAddAccountModal(false);
      setNewAccName("");
      setNewAccBalance("");
      await fetchAccounts();
      if (res.data?.id) {
        setAccountId(res.data.id);
        if (newAccType === "CASH") setPayMode("CASH");
        else if (newAccType === "UPI") setPayMode("UPI");
        else if (newAccType === "BANK") setPayMode("CARD");
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Failed to create account");
    } finally {
      setCreatingAccount(false);
    }
  };

  const [selectedRowIndex, setSelectedRowIndex] = useState(0);

  // UI state
  const [loading, setLoading]             = useState(false);
  const [receipt, setReceipt]             = useState<ReceiptData | null>(null);
  const [showScanner, setShowScanner]     = useState(false);
  const [isScanProcessing, setIsScanProcessing] = useState(false);
  const [scannedProduct, setScannedProduct] = useState<any>(null);
  const [lotPicker, setLotPicker] = useState<{ product: any } | null>(null);

  // Return Search
  const searchReturnInvoices = useCallback(async (query: string) => {
    const rawQuery = query.trim();
    setReturnSearchFailed([]);
    if (!rawQuery) {
      setReturnSearchResults([]);
      setReturnSearchError("");
      return;
    }

    setReturnSearching(true);
    setReturnSearchError("");

    const cleanQuery = rawQuery.replace(/^#+/, "").trim().toLowerCase();
    const rawQueryLower = rawQuery.toLowerCase();

    try {
      const failed: string[] = [];
      const [posRes, soRes, foRes] = await Promise.all([
        trackLoad(failed, "POS sales", posApi.getOrders({ search: cleanQuery })),
        trackLoad(failed, "Sales orders", salesApi.getSalesOrders({ search: cleanQuery })),
        trackLoad(failed, "Franchise orders", franchiseOrdersApi.getAll()),
      ]);
      setReturnSearchFailed(failed);

      const allPos = posRes.data?.data || posRes.data || [];
      const allSo = soRes.data?.data || soRes.data || [];
      const allFo = foRes.data?.data || foRes.data || [];

      const matchedPos = allPos
        .filter((o: any) => {
          if (o.status === 'CANCELLED') return false;
          const inv = (o.invoiceNum || '').toLowerCase();
          const id = (o.id || '').toLowerCase();
          const custName = (o.customer?.name || o.customerName || '').toLowerCase();
          return inv.includes(cleanQuery) ||
            ('#' + inv).includes(rawQueryLower) ||
            id === cleanQuery ||
            custName.includes(cleanQuery);
        })
        .map((o: any) => ({
          id: o.id,
          orderNumber: o.invoiceNum || o.id,
          _source: 'POS',
          partyName: o.customer?.name || o.customerName || (o.partyType === 'DEALER' ? 'Dealer' : 'Walk-in Customer'),
          partyType: o.partyType || (o.customerId ? 'CUSTOMER' : 'CUSTOMER'),
          totalAmount: Number(o.totalAmount || 0),
          createdAt: o.createdAt,
          itemsCount: (o.orderItems || []).length,
          raw: o,
        }));

      const matchedSo = allSo
        .filter((o: any) => {
          if (o.status === 'CANCELLED') return false;
          const num = (o.orderNumber || '').toLowerCase();
          const id = (o.id || '').toLowerCase();
          const custName = (o.customer?.name || '').toLowerCase();
          return num.includes(cleanQuery) ||
            ('#' + num).includes(rawQueryLower) ||
            id === cleanQuery ||
            custName.includes(cleanQuery);
        })
        .map((o: any) => ({
          id: o.id,
          orderNumber: o.orderNumber || o.id,
          _source: 'SALES_ORDER',
          partyName: o.customer?.name || 'Customer',
          partyType: 'CUSTOMER',
          totalAmount: Number(o.totalAmount || 0),
          createdAt: o.createdAt,
          itemsCount: (o.items || []).length,
          raw: o,
        }));

      const matchedFo = allFo
        .filter((o: any) => {
          if (o.status === 'CANCELLED') return false;
          const num = (o.orderNumber || '').toLowerCase();
          const id = (o.id || '').toLowerCase();
          const fName = (o.franchise?.name || '').toLowerCase();
          return num.includes(cleanQuery) ||
            ('#' + num).includes(rawQueryLower) ||
            id === cleanQuery ||
            fName.includes(cleanQuery);
        })
        .map((o: any) => ({
          id: o.id,
          orderNumber: o.orderNumber || o.id,
          _source: 'FRANCHISE',
          partyName: o.franchise?.name || 'Franchise',
          partyType: 'FRANCHISE',
          totalAmount: Number(o.totalAmount || 0),
          createdAt: o.createdAt,
          itemsCount: (o.items || []).length,
          raw: o,
        }));

      const combined = [...matchedPos, ...matchedSo, ...matchedFo];
      setReturnSearchResults(combined);

      if (combined.length === 0) {
        // "Not found" is only true when every source answered.
        if (failed.length === 0) setReturnSearchError(`No active sale invoices found matching "${rawQuery}".`);
      } else {
        // Auto-select exact match if present
        const exact = combined.find(c =>
          c.orderNumber.toLowerCase() === cleanQuery ||
          ('#' + c.orderNumber).toLowerCase() === rawQueryLower ||
          c.id.toLowerCase() === cleanQuery
        );
        if (exact) {
          setSelectedReturnInvoice(exact);
        }
      }
    } catch (err) {
      setReturnSearchError("Failed to search invoices. Please try again.");
    } finally {
      setReturnSearching(false);
    }
  }, []);

  const handleReturnProduct = () => {
    setShowReturnModal(true);
    setReturnSearchQuery("");
    setReturnSearchResults([]);
    setSelectedReturnInvoice(null);
    setReturnSearchError("");
    setReturnSearchFailed([]);
  };

  const handleReturnSearchChange = (val: string) => {
    setReturnSearchQuery(val);
    setSelectedReturnInvoice(null);
    if (returnSearchDebounceRef.current) {
      clearTimeout(returnSearchDebounceRef.current);
    }
    if (val.trim().length >= 2) {
      returnSearchDebounceRef.current = setTimeout(() => {
        searchReturnInvoices(val);
      }, 300);
    } else {
      setReturnSearchResults([]);
      setReturnSearchError("");
    }
  };

  const handleProceedToReturn = () => {
    if (!selectedReturnInvoice) {
      toast.error("Please select a valid sale invoice");
      return;
    }
    setShowReturnModal(false);
    router.push(
      `/sales/returns?invoiceNum=${encodeURIComponent(selectedReturnInvoice.orderNumber)}&orderId=${encodeURIComponent(selectedReturnInvoice.id)}&source=${encodeURIComponent(selectedReturnInvoice._source)}`
    );
  };

  const searchRef    = useRef<HTMLInputElement>(null);
  const partyDropRef = useRef<HTMLDivElement>(null);

  // ── Fetch products & accounts ─────────────────────────────────────────────

  const fetchProducts = useCallback(() => {
    setProdsLoad(true);
    const userStr = typeof window !== "undefined" ? localStorage.getItem("user") : null;
    const user = userStr ? JSON.parse(userStr) : null;
    const params: any = { take: 300 };
    if (user?.franchiseId) {
      params.franchiseId = user.franchiseId;
    }
    api.get("/api/products", { params })
      .then(res => {
        const data: any[] = res.data?.data || res.data || [];
        const mapped = data.map(p => ({
          id: p.id,
          name: p.name,
          // The variant's configured SKU: Product.sku (kept in sync with Item
          // Master), else the SKU of the Stock Hub item it resolved to; null
          // only when neither has one.
          sku: [p.sku, p.inventorySku].map((s: any) => (typeof s === "string" ? s.trim() : "")).find(Boolean) || null,
          // Applicable price per channel, resolved by the backend with the
          // same rule checkout charges with (null = not billable).
          sellingPrices: (p.sellingPrices || {}) as Record<string, number | null>,
          price: p.sellingPrices?.CUSTOMER ?? 0,
          taxPercent: p.taxPercent ?? p.gstRate ?? 0,
          category: p.category || p.categoryName || "General",
          stock: p.currentStock ?? p.stock ?? null,
          packSize: p.packSize as { qty: number; unit: string } | null | undefined,
          discountType: p.discountType || "PERCENT",
          discountValue: p.discountValue || 0,
        }));
        setProducts(mapped);
        const cats = Array.from(new Set(mapped.map(p => p.category).filter(Boolean))) as string[];
        setCategories(["All", ...cats]);
      })
      .catch((err: any) => {
        toast.error(err?.response?.data?.error || "Failed to load products");
      })
      .finally(() => setProdsLoad(false));
  }, []);

  const fetchAccounts = useCallback(() => {
    accountsApi.getAll().then(res => {
      const data: any[] = res.data?.data || res.data || [];
      setAccounts(data);
      if (data.length) setAccountId(data[0].id);
    }).catch(() => {});
  }, []);

  useEffect(() => { fetchProducts(); fetchAccounts(); }, [fetchProducts, fetchAccounts]);
  // Prices changed in Set Price (another tab) show up when the cashier comes back.
  useEffect(() => {
    const onFocus = () => fetchProducts();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [fetchProducts]);

  // Auto-select matching account for payment mode
  useEffect(() => {
    if (!accounts.length) return;
    const typeMap: Record<string, string> = { CASH: "CASH", UPI: "UPI", CARD: "BANK" };
    const target = typeMap[payMode];
    const cur = accounts.find(a => a.id === accountId);
    if (!cur || cur.type !== target) {
      const match = accounts.find(a => a.type === target);
      if (match) {
        setAccountId(match.id);
      } else {
        setAccountId("");
      }
    }
  }, [payMode, accounts, accountId]);

  // ── Party search ──────────────────────────────────────────────────────────

  // Open the Add Customer/Dealer form, pre-filled from what was typed in the
  // search box (digits → phone, otherwise → name).
  const openAddParty = () => {
    const q = partySearch.trim();
    const isPhone = /^[\d\s\-+()]{6,}$/.test(q);
    setAddPartySeed(q ? { name: isPhone ? "" : q, phone: isPhone ? q.replace(/\D/g, "") : "" } : undefined);
    setShowPartyDrop(false);
    setShowAddParty(true);
  };

  const pickParty = (p: any) => {
    setShowAddParty(false);
    setAddPartySeed(undefined);
    setSelectedParty(p);
    setPartySearch(p.name || "");
    setPartyResults([]);
  };

  // Failures reject: the form shows the reason and keeps what was typed.
  const saveNewParty = async (data: QuickPartyData) => {
    let created: any;
    if (partyType === "DEALER") {
      const userStr = typeof window !== "undefined" ? localStorage.getItem("user") : null;
      const user = userStr ? JSON.parse(userStr) : null;
      // Backend resolves HQ when a super admin sends no franchiseId.
      const res = await dealersApi.create({ ...data, franchiseId: user?.franchiseId || undefined });
      created = (res as any).data?.dealer || (res as any).data;
    } else {
      const res = await customersApi.create({ ...data, ...(partyOption === "WHITE_LABEL" ? { isWhiteLabel: true } : {}) });
      created = (res as any).data;
    }
    toast.success(`${partyType === "DEALER" ? "Dealer" : "Customer"} "${created?.name}" added`);
    if (created?.id) pickParty(created);
    else setShowAddParty(false);
  };

  const findPartyByPhone = async (phone: string) => {
    const res: any = partyType === "DEALER"
      ? await api.get("/api/dealers", { params: { search: phone } })
      : await customersApi.search(phone);
    const list = res.data?.data || res.data || [];
    return (Array.isArray(list) ? list : []).find((p: any) => String(p.phone || p.contactNum || "").replace(/\D/g, "").slice(-10) === phone) || null;
  };

  const cannotUseParty = (p: any) =>
    partyType === "DEALER" && p.status === "INACTIVE" ? "This dealer is inactive, so it can't be billed."
      : !partyInOption(partyOption, p) ? `This number belongs to a ${p.isWhiteLabel ? "White Label" : "normal"} customer. Change the tab to bill them.`
      : "";

  // Party list: everyone of the active type as soon as the box is opened,
  // narrowed as the cashier types (from the first letter). Inactive dealers
  // and the HQ franchise can't be billed, so they aren't offered.
  const partyKey = searchParam(partySearch) ?? ""; // trimmed: trailing spaces don't refetch
  useEffect(() => {
    if (!showPartyDrop) return;
    const q = partyKey;
    let cancelled = false; // a newer search / party type makes this response stale
    if (q) setPartyLoading(true);
    const t = setTimeout(() => {
      setPartyLoading(true);
      const params = q ? { search: q } : undefined;
      const req: Promise<any> =
        partyType === "CUSTOMER" ? (q ? customersApi.search(q) : api.get("/api/customers"))
        : partyType === "FRANCHISE" ? franchiseApi.getAll(params)
        : api.get("/api/dealers", { params });
      req.then(res => {
        if (cancelled) return;
        const data = res.data?.data || res.data || [];
        const list = (Array.isArray(data) ? data : [])
          .filter((p: any) => !(partyType === "DEALER" && p.status === "INACTIVE") && !(partyType === "FRANCHISE" && p.isHQ))
          .filter((p: any) => partyInOption(partyOption, p) && matchesSearch(q, p.name, p.phone, p.contactNum));
        setPartyResults(dedupeById(list).slice(0, 50));
      }).catch(() => { if (!cancelled) setPartyResults([]); })
        .finally(() => { if (!cancelled) setPartyLoading(false); });
    }, q ? SEARCH_DEBOUNCE_MS : 0);
    return () => { cancelled = true; clearTimeout(t); };
  }, [partyKey, partyType, partyOption, showPartyDrop]);

  // Close party dropdown on outside click
  useEffect(() => {
    const fn = (e: MouseEvent) => {
      if (partyDropRef.current && !partyDropRef.current.contains(e.target as Node))
        setShowPartyDrop(false);
    };
    document.addEventListener("mousedown", fn);
    return () => document.removeEventListener("mousedown", fn);
  }, []);

  const popupOpen = showCreditModal || showAddParty || showScanner || showReturnModal || showAddAccountModal || Boolean(lotPicker);

  // ESC clears cart
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const interactive = Boolean(target?.closest('input, select, textarea, button, [contenteditable="true"], [role="dialog"], [aria-modal="true"]'));
      if (e.key === "Escape" && !receipt && !popupOpen) {
        setCart([]); setSelectedParty(null); setPartySearch(""); setDiscount(""); setPaidAmount(""); setSearch("");
        searchRef.current?.focus();
      }
      if (e.key === " " && !popupOpen && !interactive) {
        e.preventDefault(); searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [receipt, popupOpen]);

  // ── Cart helpers ──────────────────────────────────────────────────────────

  // Channel prices default to 0 (unconfigured, not "genuinely free") on
  // items that predate these fields — only a positive value counts as
  // configured, otherwise fall back to the generic base price.
  // Search display, add-to-cart and the channel re-price below all read the
  // same backend-resolved price, so a displayed price is always billable.
  // Price shown in search / scan: the product's Set Price for the active
  // mode (Customer / Dealer / Franchise), or "Awaiting Price" — never ₹0.
  const posPriceLabel = (p: any) => catalogPrice(getPrice(p, partyOption));

  const getPrice = (p: any, type: string): number => {
    const v = Number(p.sellingPrices?.[type]);
    return Number.isFinite(v) && v > 0 ? v : 0;
  };

  // "Customer Retail Discount" is exactly that — a customer-channel-only
  // modifier configured on the item master. Dealer/Franchise sell at their
  // own channel price with no discount layered on top unless a manual
  // discount is entered at checkout.
  const getItemDiscount = (p: any, type: string, price: number) => {
    if (type !== "CUSTOMER" || !(p.discountValue > 0)) return 0;
    return p.discountType === "PERCENT" ? price * (p.discountValue / 100) : p.discountValue;
  };

  // Standard line (master price, FIFO stock) — the original add-to-cart.
  const addStandardToCart = (p: any) => {
    if (!(getPrice(p, partyOption) > 0)) { toast.error(`"${p.name}" has no selling price`); return; }
    const ex = cart.find(i => i.id === p.id);
    const cur = ex?.quantity || 0;
    if (p.stock !== null && cur >= p.stock) { toast.error(`Only ${p.stock} left in stock`); return; }
    const actualPrice = getPrice(p, partyOption);
    const itemDiscount = getItemDiscount(p, partyOption, actualPrice);
    setCart(prev => ex
      ? prev.map(i => i.id === p.id ? { ...i, quantity: i.quantity + 1 } : i)
      : [...prev, { id: p.id, name: p.name, sku: p.sku, price: actualPrice, quantity: 1, taxPercent: p.taxPercent, stock: p.stock, itemDiscount }]
    );
  };

  // ── Lot selection (finished-goods lots) ───────────────────────────────────
  // Fast billing: scanning / picking a product adds the standard line (stock
  // issued oldest lot first). A cashier can still pin a line to specific lots
  // with "Select lots"; every lot sells at the mode's price — a lot only
  // decides which stock is issued. Re-scanning a product already on a lot
  // line adds one to that lot while it has stock.
  const lotOptionsRef = useRef<Record<string, SaleLot[]>>({});
  const lotLine = (p: any, lot: SaleLot, quantity: number): CartItem => {
    const price = getPrice(p, partyOption);
    return {
      id: `${p.id}::${lot.id}`, productId: p.id, lotId: lot.id, lotNumber: lot.lotNumber,
      name: p.name, sku: p.sku, price, quantity, taxPercent: lot.taxPercent, stock: lot.availableQty,
      itemDiscount: getItemDiscount(p, partyOption, price),
    };
  };

  const addToCart = (p: any) => {
    const lotLines = cart.filter(i => productIdOf(i) === p.id && i.lotId);
    if (!lotLines.length) { addStandardToCart(p); return; }
    const room = [...lotLines].reverse().find(i => i.stock == null || i.quantity < i.stock);
    if (room) setCart(prev => prev.map(i => i.id === room.id ? { ...i, quantity: i.quantity + 1 } : i));
    else setLotPicker({ product: p });
  };

  // Replaces every line of the product (standard or lot) with the chosen lots.
  const applyPosLots = (allocations: LotAllocation[]) => {
    const p = lotPicker?.product;
    if (!p) return;
    const lots = lotOptionsRef.current[p.id] || [];
    setCart(prev => {
      const first = prev.findIndex(i => productIdOf(i) === p.id);
      const kept = prev.filter(i => productIdOf(i) !== p.id);
      const at = first < 0 ? kept.length : prev.slice(0, first).filter(i => productIdOf(i) !== p.id).length;
      const lines = allocations.map(a => {
        const lot = lots.find(l => l.id === a.lotId);
        return lot ? lotLine(p, lot, a.quantity) : null;
      }).filter(Boolean) as CartItem[];
      return [...kept.slice(0, at), ...lines, ...kept.slice(at)];
    });
    setLotPicker(null);
  };

  // Cart lines are priced at add-time; if the party channel changes after
  // items are already in the cart, re-derive each line's price/discount
  // against the newly selected channel so the cart never shows a Customer
  // price while a Dealer/Franchise channel is active (or vice versa).
  useEffect(() => {
    if (!products.length) return;
    setCart(prev => prev.map(item => {
      const p = products.find(pr => pr.id === productIdOf(item));
      if (!p) return item;
      // Lot lines too: a lot never prices a line, the mode's price does.
      const price = getPrice(p, partyOption);
      // Keep a cashier-edited discount (bounded to the new price).
      const itemDiscount = item.discountEdited ? Math.min(item.itemDiscount, price) : getItemDiscount(p, partyOption, price);
      return price === item.price && itemDiscount === item.itemDiscount ? item : { ...item, price, itemDiscount };
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partyOption, products]);

  const updateQty = (id: string, delta: number) => {
    setCart(prev => prev.map(i => {
      if (i.id !== id) return i;
      // A lot line is limited by its lot's stock; a standard line by the product's.
      const limit = i.lotId ? i.stock : products.find(x => x.id === id)?.stock;
      const q = i.quantity + delta;
      if (delta > 0 && limit != null && q > limit) { toast.error(`Only ${limit} available${i.lotNumber ? ` in lot ${i.lotNumber}` : ""}`); return i; }
      return q <= 0 ? null as any : { ...i, quantity: q };
    }).filter(Boolean));
  };

  const removeItem = (id: string) => setCart(prev => prev.filter(i => i.id !== id));

  // Set a line's discount from the ₹ amount for the whole line (what the
  // DISCOUNT column shows); stored per unit so qty changes scale it.
  const setLineDiscount = (id: string, lineAmount: number) => {
    setCart(prev => prev.map(i => {
      if (i.id !== id) return i;
      const perUnit = i.quantity > 0 ? Math.min(Math.max(0, lineAmount) / i.quantity, i.price) : 0;
      return { ...i, itemDiscount: perUnit, discountEdited: true };
    }));
  };

  // ── Totals ─────────────────────────────────────────────────────────────────

  const round2 = (value: number) => Number(value.toFixed(2)); // same rounding as the server
  const subtotal   = round2(cart.reduce((s, i) => s + i.price * i.quantity, 0));
  const gst        = round2(cart.reduce((s, i) => s + i.price * i.quantity * ((i.taxPercent || 0) / 100), 0));
  const productDiscounts = round2(cart.reduce((s, i) => s + (i.itemDiscount * i.quantity), 0));
  const manualDisc = Math.max(0, parseFloat(discount) || 0);
  const cappedManualDisc = Math.min(manualDisc, Math.max(0, subtotal + gst - productDiscounts));
  const discAmt    = round2(Math.max(0, cappedManualDisc + productDiscounts));
  const rawTotal   = round2(Math.max(0, subtotal + gst - discAmt));
  // Round-off always goes UP to the next rupee (never down). Rounded to paise
  // first so float noise like 220.0000001 doesn't bump an exact total.
  // Must match POSService.checkout on the backend.
  const total      = Math.ceil(Number(rawTotal.toFixed(2)));
  const roundOff   = parseFloat((total - rawTotal).toFixed(2));
  const paidAmount = paidExact ? String(total) : typedPaid;
  const received   = Math.max(0, Number(paidAmount) || 0);
  const changeDue  = Math.max(0, round2(received - total));
  // Part of the bill the customer still has to pay.
  const receivable = Math.max(0, round2(total - received));

  // Estimated cost & profit for the bill — priced and costed on the server
  // exactly as checkout would (excl. GST, after line and bill discounts).
  // Only for roles allowed to see cost; never changes the price or the bill.
  // Franchise-party bills go through Franchise Orders, not POS checkout.
  const { user: authUser } = useAuth();
  const showProfit = canViewCost(authUser) && partyType !== "FRANCHISE";
  const [profitOpen, setProfitOpen] = useState(false);
  const profitPayload = {
    franchiseId: (authUser as any)?.franchiseId || null,
    partyType,
    partyId: selectedParty?.id,
    manualDiscount: manualDisc,
    items: cart.map(i => ({ productId: productIdOf(i), quantity: i.quantity, ...(i.lotId ? { inventoryBatchId: i.lotId } : {}), ...(i.discountEdited ? { discountPerUnit: i.itemDiscount } : {}) })),
  };
  const profitKey = cart.length ? JSON.stringify(profitPayload) : "";
  const profit = useProfitEstimate(() => posApi.estimateProfit(profitPayload), profitKey, showProfit);
  const lineEstimate = (idx: number) => profit.estimate?.lines[idx] ?? null;

  // ── Checkout ───────────────────────────────────────────────────────────────

  // `credit` = "Other/Credit Payments": bill a real Customer/Dealer and
  // collect only `paidNow` (0..total) now; the rest stays outstanding.
  const handleCheckout = async (credit?: { paidNow: number }) => {
    if (!cart.length) { toast.error("Cart is empty"); return; }
    if (!accountId && !(credit && credit.paidNow === 0)) { toast.error("Select a payment account"); return; }
    if (partyOption === "WHITE_LABEL" && !selectedParty) {
      toast.error("Select a White Label customer first — a walk-in bill uses the Customer price.");
      return;
    }
    // Less money than the bill: the rest is saved as receivable from the
    // selected customer. A walk-in has nobody to collect it from later.
    if (!credit && partyType !== "FRANCHISE" && received < total - 0.01) {
      if (received <= 0) {
        toast.error("Enter the amount received, or press Exact.");
        return;
      }
      if (!selectedParty) {
        toast.error(`₹${receivable.toLocaleString("en-IN")} is still to be received. Select or add the customer, or collect the full amount.`);
        return;
      }
      credit = { paidNow: received };
    }

    setLoading(true);
    try {
      let orderId = "";
      let invoiceNum = "";
      let isCredit = false;
      // Franchise credit orders are recomputed server-side (real per-product
      // GST, plus a flat delivery charge never shown in this UI) — the
      // receipt must reflect what the franchise is actually billed, not the
      // locally-computed Counter Billing totals (see BUG 2).
      let receiptSubtotal = subtotal;
      let receiptGst = gst;
      let receiptDiscount = discAmt;
      let receiptDelivery = 0;
      let receiptTotal = total;
      let serverPaid: number | undefined;

      if (partyType === "FRANCHISE" && selectedParty) {
        // Franchise order flow — this books an order against the
        // franchise's credit ledger (see FranchiseOrderService.createOrder);
        // it is NOT a payment, and the discount entered below is not
        // honored by that endpoint (no discount field exists on
        // FranchiseOrder), so it's intentionally not sent here — the UI
        // warns the cashier separately when a discount is present.
        const res = await api.post("/api/franchise-orders", {
          franchiseId: selectedParty.id,
          items: cart.map(i => ({ productId: productIdOf(i), productName: i.name, quantity: i.quantity, unitPrice: i.price, totalPrice: i.price * i.quantity })),
          notes: `POS Sale - Franchise Credit`,
        });
        orderId = res.data?.id || res.data?.orderId || "";
        invoiceNum = res.data?.orderNumber || orderId;
        isCredit = true;
        receiptSubtotal = res.data?.subtotal ?? subtotal;
        receiptGst = res.data?.taxAmount ?? gst;
        receiptDiscount = 0;
        receiptDelivery = res.data?.deliveryCharges ?? 0;
        receiptTotal = res.data?.totalAmount ?? (receiptSubtotal + receiptGst + receiptDelivery);
      } else {
        // Customer / Dealer → POS checkout (real payment)
        const userStr = typeof window !== "undefined" ? localStorage.getItem("user") : null;
        const user = userStr ? JSON.parse(userStr) : null;
        const displayName = selectedParty?.name || "Walk-in Customer";
        const res = await posApi.checkout({
          franchiseId: user?.franchiseId || null,
          customerId: partyType === "CUSTOMER" ? selectedParty?.id : undefined,
          // Dealer sales have no Customer.id, but they do have a real
          // Dealer.id — pass it separately (Order.partyId/partyType) so the
          // backend can attribute the sale/payment to the actual dealer
          // instead of silently discarding the selection (see BUG 1).
          partyType,
          partyId: partyType === "DEALER" ? selectedParty?.id : undefined,
          accountId,
          customerName: displayName,
          customerPhone: selectedParty?.phone || selectedParty?.contactNum,
          paymentMode: payMode,
          orderType: partyType === "DEALER" ? "wholesale" : "counter",
          subTotal: subtotal,
          taxAmount: gst,
          discountAmount: discAmt,
          // The per-item "Customer Retail Discount" portion is recomputed
          // and validated server-side from the item master — only the
          // cashier-entered manual discount is sent separately so the
          // backend can trust it (bounded to the bill total) without also
          // trusting a client-claimed product-discount figure.
          manualDiscount: manualDisc,
          totalAmount: total,
          items: cart.map(i => ({
            productId: productIdOf(i),
            quantity: i.quantity,
            unitPrice: i.price,
            totalPrice: i.price * i.quantity,
            taxPercent: i.taxPercent,
            // Lot line: charged the lot's price and deducted from that lot.
            ...(i.lotId ? { inventoryBatchId: i.lotId } : {}),
            ...(i.discountEdited ? { discountPerUnit: i.itemDiscount } : {}),
          })),
          // A normal sale must carry the amount actually collected — the
          // server rejects it if that doesn't cover the bill.
          ...(credit
            ? { creditSale: true, paidAmount: credit.paidNow }
            : { paidAmount: paidAmount.trim() === "" ? undefined : Number(paidAmount) }),
        });
        orderId = res.data?.id || res.data?.orderId || "";
        invoiceNum = res.data?.invoiceNum || orderId;
        receiptSubtotal = res.data?.subTotal ?? subtotal;
        receiptGst = res.data?.taxAmount ?? gst;
        receiptDiscount = res.data?.discountAmount ?? discAmt;
        receiptTotal = res.data?.totalAmount ?? total;
        // Trust what the server actually saved, not what was requested.
        const payments: any[] = Array.isArray(res.data?.payments) ? res.data.payments : [];
        serverPaid = res.data?.paymentStatus === "PAID"
          ? receiptTotal
          : payments.filter(p => !p.isCancelled).reduce((s, p) => s + (Number(p.paidAmount) || 0), 0);
        if (credit && res.data?.paymentStatus === "PAID" && credit.paidNow < receiptTotal) {
          toast.error("The server saved this bill as FULLY PAID, not credit. The backend is running old code — restart it, then cancel/re-enter this bill.", { duration: 10000 });
        }
      }

      const paidNow = serverPaid ?? (credit ? Math.min(credit.paidNow, receiptTotal) : receiptTotal);

      const saved: ReceiptData = {
        orderId,
        invoiceNum,
        party: selectedParty,
        partyType,
        items: [...cart],
        subtotal: receiptSubtotal,
        gst: receiptGst,
        discount: receiptDiscount,
        deliveryCharge: receiptDelivery,
        total: receiptTotal,
        paymentMode: payMode,
        isCredit,
        creditSale: !!credit || (!isCredit && paidNow < receiptTotal - 0.01),
        paidNow: isCredit ? 0 : paidNow,
        balanceDue: isCredit ? receiptTotal : Math.max(0, receiptTotal - paidNow),
        tendered: isCredit ? 0 : credit ? credit.paidNow : received,
        timestamp: new Date(),
      };
      setReceipt(saved);
      setShowCreditModal(false);
      void printReceipt(saved); // never fails the sale: it is already saved

      // Stock numbers shown on-screen go stale after a sale (server-side
      // re-validation already prevents overselling — this is purely
      // cosmetic) — refresh so the grid reflects the just-sold quantities.
      fetchProducts();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("erp:refresh-inventory"));
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Checkout failed");
    } finally {
      setLoading(false);
    }
  };

  const openCreditModal = () => {
    if (!cart.length || loading) return;
    if (!selectedParty) {
      toast.error(`Select a ${partyType === "DEALER" ? "dealer" : "customer"} first — a credit bill must be against a named party`);
      return;
    }
    setCreditPaidNow(paidAmount && Number(paidAmount) > 0 ? String(Math.min(Number(paidAmount), total)) : "");
    setShowCreditModal(true);
  };

  const handleNewOrder = () => {
    setReceipt(null);
    setCart([]);
    setSelectedParty(null);
    setPartySearch("");
    setDiscount("");
    setPaidAmount("");
    searchRef.current?.focus();
  };

  // ── Print ──────────────────────────────────────────────────────────────────

  // The shop's name, address and GSTIN from Settings → Company (a branch gets
  // its own). Kept once loaded; a failed load is tried again on the next print.
  const sellerRef = useRef<Promise<ReceiptSeller> | null>(null);
  const loadSeller = useCallback(() => {
    if (!sellerRef.current) {
      sellerRef.current = settingsApi.getCompanyProfile().then((res: any) => res.data || {});
      sellerRef.current.catch(() => { sellerRef.current = null; });
    }
    return sellerRef.current;
  }, []);
  useEffect(() => { loadSeller().catch(() => {}); }, [loadSeller]);

  const printReceipt = async (r: ReceiptData) => {
    let seller: ReceiptSeller = {};
    try {
      seller = await loadSeller();
    } catch {
      toast.error("Shop details could not be loaded, so the bill prints without them.");
    }
    if (!printReceiptHtml(buildReceiptHtml(r, seller))) toast.error("Could not open the print dialog. The bill is saved; press Print again.");
  };

  // ── Filtered products ──────────────────────────────────────────────────────

  // Matches by product name or SKU.
  const filtered = products.filter(p =>
    (activeCategory === "All" || p.category === activeCategory) &&
    matchesSearch(search, p.name, p.sku)
  );

  // ── Keyboard Shortcuts & Actions ──────────────────────────────────────────
  
  const handleF2 = useCallback(() => {
    if (cart.length === 0 || selectedRowIndex < 0 || selectedRowIndex >= cart.length) return;
    const item = cart[selectedRowIndex];
    const qty = window.prompt(`Enter new quantity for ${item.name}:`, item.quantity.toString());
    if (qty === null) return;
    const nextQty = Number(qty);
    if (!Number.isFinite(nextQty) || nextQty <= 0) {
      toast.error("Enter a quantity greater than zero");
      return;
    }
    const limit = item.lotId ? item.stock : products.find(x => x.id === item.id)?.stock;
    if (limit != null && nextQty > limit) {
      toast.error(`Only ${limit} available${item.lotNumber ? ` in lot ${item.lotNumber}` : ""}`);
      return;
    }
    setCart(c => c.map((x, i) => i === selectedRowIndex ? { ...x, quantity: nextQty } : x));
  }, [cart, selectedRowIndex, products]);

  const handleF3 = useCallback(() => {
    if (cart.length === 0 || selectedRowIndex < 0 || selectedRowIndex >= cart.length) return;
    const item = cart[selectedRowIndex];
    const current = ((item.itemDiscount || 0) * item.quantity).toFixed(2);
    const disc = window.prompt(`Enter discount (₹) for ${item.name} (whole line, ${item.quantity} qty):`, current);
    if (disc !== null && disc.trim() !== "" && !isNaN(Number(disc))) setLineDiscount(item.id, Number(disc));
  }, [cart, selectedRowIndex]);

  const handleF4 = useCallback(() => {
    if (cart.length === 0 || selectedRowIndex < 0 || selectedRowIndex >= cart.length) return;
    const item = cart[selectedRowIndex];
    if (window.confirm(`Remove ${item.name} from cart?`)) {
      setCart(c => c.filter((_, i) => i !== selectedRowIndex));
      if (selectedRowIndex >= cart.length - 1) setSelectedRowIndex(Math.max(0, cart.length - 2));
    }
  }, [cart, selectedRowIndex]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (popupOpen) return;
      // The bill is already saved: Ctrl+P prints it again, never saves again.
      if (receipt) {
        if (e.ctrlKey && e.key.toLowerCase() === "p") { e.preventDefault(); void printReceipt(receipt); }
        return;
      }
      // F-keys and Ctrl shortcuts work while typing (the cashier's cursor is
      // normally in the search box); only the arrows belong to other controls.
      const target = e.target instanceof Element ? e.target : null;
      const ownsArrows = target !== searchRef.current && Boolean(target?.closest('input, select, textarea, [contenteditable="true"], [role="dialog"]'));
      if (e.key === "F2") { e.preventDefault(); handleF2(); }
      if (e.key === "F3") { e.preventDefault(); handleF3(); }
      if (e.key === "F4") { e.preventDefault(); handleF4(); }
      if (e.key === "F9") { 
        e.preventDefault(); 
        const d = window.prompt("Enter overall bill discount (₹):", discount);
        if (d !== null && !isNaN(Number(d))) setDiscount(d);
      }
      if (e.key === "ArrowDown" && !ownsArrows) {
        e.preventDefault();
        setSelectedRowIndex(prev => Math.min(cart.length - 1, prev + 1));
      }
      if (e.key === "ArrowUp" && !ownsArrows) {
        e.preventDefault();
        setSelectedRowIndex(prev => Math.max(0, prev - 1));
      }
      if (e.ctrlKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        if (cart.length > 0 && accountId && !loading) handleCheckout();
      }
      if (e.ctrlKey && e.key.toLowerCase() === "m") {
        e.preventDefault();
        openCreditModal();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleF2, handleF3, handleF4, discount, cart.length, accountId, loading, handleCheckout, openCreditModal, popupOpen, receipt, printReceipt]);


  // ══════════════════════════════════════════════════════════════════════════
  // RECEIPT VIEW
  // ══════════════════════════════════════════════════════════════════════════

  if (receipt) {
    return (
      <div className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center bg-gray-50 dark:bg-background p-4 w-full min-w-0">
        <div className="bg-white dark:bg-card rounded-2xl shadow-xl border border-gray-200 dark:border-white/10 w-full max-w-sm mx-auto overflow-hidden">
          {/* Header */}
          <div className="px-6 py-5 text-center text-white" style={{ background: receipt.isCredit ? "#8b5cf6" : BRAND_ORANGE }}>
            <div className="w-14 h-14 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-3">
              <ShoppingBag size={28} />
            </div>
            <div className="text-lg font-bold">
              {receipt.isCredit ? "Order Placed — Billed to Franchise Credit"
                : receipt.creditSale && receipt.balanceDue > 0 ? (receipt.paidNow > 0 ? "Partially Paid — Credit Bill Saved" : "Credit Bill Saved")
                : "Payment Successful"}
            </div>
            <div className="text-2xl font-black mt-1">{fmt(receipt.total)}</div>
            <div className="text-xs opacity-80 mt-1">
              {receipt.isCredit ? `Franchise Credit · ${receipt.partyType}`
                : receipt.creditSale && receipt.balanceDue > 0 ? `Credit · ${receipt.partyType}`
                : `${receipt.paymentMode} · ${receipt.partyType}`}
            </div>
          </div>

          {/* Details */}
          <div className="px-6 py-4 space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-gray-500 dark:text-slate-400">Bill No</span>
              <span className="font-semibold text-gray-800 dark:text-white">#{receipt.invoiceNum}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500 dark:text-slate-400">{receipt.partyType}</span>
              <span className="font-semibold text-gray-800 dark:text-white">{receipt.party?.name || "Walk-in Customer"}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500 dark:text-slate-400">Items</span>
              <span className="font-semibold text-gray-800 dark:text-white">{receipt.items.length} items · {receipt.items.reduce((s, i) => s + i.quantity, 0)} qty</span>
            </div>
            <div className="border-t border-gray-100 dark:border-white/5 pt-3 space-y-1">
              <div className="flex justify-between text-xs text-gray-500 dark:text-slate-400"><span>Subtotal</span><span className="dark:text-slate-200">{fmt(receipt.subtotal)}</span></div>
              <div className="flex justify-between text-xs text-gray-500 dark:text-slate-400"><span>GST</span><span className="dark:text-slate-200">{fmt(receipt.gst)}</span></div>
              {receipt.deliveryCharge > 0 && <div className="flex justify-between text-xs text-gray-500 dark:text-slate-400"><span>Delivery</span><span className="dark:text-slate-200">{fmt(receipt.deliveryCharge)}</span></div>}
              {receipt.discount > 0 && <div className="flex justify-between text-xs text-green-600 dark:text-green-400"><span>Discount</span><span>-{fmt(receipt.discount)}</span></div>}
              {Math.abs(receipt.total - (receipt.subtotal + receipt.gst + receipt.deliveryCharge - receipt.discount)) > 0.001 && (
                <div className="flex justify-between text-xs text-gray-500 dark:text-slate-400">
                  <span>Round Off</span>
                  <span>{receipt.total - (receipt.subtotal + receipt.gst + receipt.deliveryCharge - receipt.discount) > 0 ? "+" : ""}{(receipt.total - (receipt.subtotal + receipt.gst + receipt.deliveryCharge - receipt.discount)).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-gray-800 dark:text-white pt-1 border-t border-gray-100 dark:border-white/5"><span>Total</span><span>{fmt(receipt.total)}</span></div>
            </div>
            {receipt.creditSale && receipt.balanceDue > 0 && (
              <div className="space-y-1 text-xs border border-rose-200 dark:border-rose-500/20 bg-rose-50 dark:bg-rose-500/10 rounded-lg px-3 py-2">
                <div className="flex justify-between text-gray-600 dark:text-slate-300"><span>Paid now</span><span className="font-mono">{fmt(receipt.paidNow)}</span></div>
                <div className="flex justify-between font-bold text-rose-600 dark:text-rose-400"><span>Balance due</span><span className="font-mono">{fmt(receipt.balanceDue)}</span></div>
              </div>
            )}
            {changeFor(receipt) > 0 && (
              <div className="space-y-1 text-xs border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50 dark:bg-emerald-500/10 rounded-lg px-3 py-2">
                <div className="flex justify-between text-gray-600 dark:text-slate-300"><span>Received</span><span className="font-mono">{fmt(receipt.tendered)}</span></div>
                <div className="flex justify-between text-sm font-bold text-emerald-700 dark:text-emerald-400"><span>Return to customer</span><span className="font-mono">{fmt(changeFor(receipt))}</span></div>
              </div>
            )}
            {receipt.isCredit && (
              <div className="text-[11px] text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/20 rounded-lg px-3 py-2">
                This was not a cash/card/UPI payment — it was billed to the franchise's outstanding credit balance. Collect payment separately via Franchise Orders.
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="px-6 pb-6 flex gap-2">
            <button onClick={() => printReceipt(receipt)} className="flex-1 flex items-center justify-center gap-2 border border-gray-200 dark:border-white/10 text-gray-600 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-white/5 py-2.5 rounded-xl text-sm font-medium transition-colors">
              <Printer size={15} /> Print Again
            </button>
            <button onClick={handleNewOrder} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2.5 rounded-xl text-sm font-semibold transition-colors">
              New Bill
            </button>
          </div>
        </div>
      </div>
    );
  }


    // ══════════════════════════════════════════════════════════════════════════
  // MAIN POS VIEW
  // ══════════════════════════════════════════════════════════════════════════

  const activeTab = PARTY_TABS.find(t => t.type === partyOption)!;

  return (
    <div className="flex flex-col xl:flex-row h-auto min-h-[calc(100vh-3.5rem)] xl:h-[calc(100vh-3.5rem)] xl:min-h-0 bg-[#F5F6FA] dark:bg-background -m-3 sm:-m-4 md:-m-6 w-[calc(100%+1.5rem)] sm:w-[calc(100%+2rem)] md:w-[calc(100%+3rem)] min-w-0 overflow-visible xl:overflow-hidden">

      {/* ── LEFT: Products ─────────────────────────────────────────────────── */}
      <div className="flex-[3] flex flex-col min-w-0 overflow-visible xl:overflow-hidden">

        {/* Search bar */}
        <div className="bg-white dark:bg-card border-b border-gray-200 dark:border-white/5 px-4 py-3 shrink-0 w-full min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-0 sm:min-w-[200px]">
              <SearchAutocomplete<any>
                id="pos-product-search"
                label="Search products"
                placeholder="Search products by name or SKU (Space to focus)..."
                inputRef={searchRef}
                value={search}
                onInputChange={setSearch}
                onClear={() => setSearch("")}
                options={search.trim() ? filtered.slice(0, 50) : []}
                getOptionKey={p => p.id}
                inputClassName="bg-gray-50 rounded-xl py-2.5 focus:border-blue-500"
                onSelect={p => {
                  addToCart(p);
                  setSearch("");
                  searchRef.current?.focus();
                }}
                renderOption={p => (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-gray-800 dark:text-white flex items-center gap-2 truncate">
                        {p.name}
                        {formatPackSize(p.packSize) && (
                          <span className="text-xs font-bold text-gray-400 dark:text-slate-500">· {formatPackSize(p.packSize)}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-gray-500 dark:text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>{p.sku || "No SKU"}</span>
                        {p.category && <span>· {p.category}</span>}
                        {p.stock !== null && (
                          <span className={clsx(
                            "font-bold",
                            p.stock === 0 ? "text-red-500" : p.stock <= 5 ? "text-amber-500" : "text-green-500"
                          )}>
                            · {p.stock === 0 ? "OUT OF STOCK" : `${p.stock} IN STOCK`}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-sm font-black text-right shrink-0" style={{ color: BRAND_ORANGE }}>
                      {posPriceLabel(p).label}
                    </div>
                  </div>
                )}
              />
            </div>
            <button
              onClick={() => { setShowScanner(true); setScannedProduct(null); }}
              className="p-2.5 border border-gray-200 dark:border-white/10 rounded-xl text-gray-500 dark:text-slate-300 hover:text-[#f58220] hover:bg-gray-50 dark:hover:bg-white/5 transition-colors flex items-center gap-1.5 font-bold text-xs shrink-0"
            >
              <Barcode size={15} /> Scan Barcode
            </button>
            <button
              onClick={handleReturnProduct}
              className="p-2.5 border border-gray-200 dark:border-white/10 rounded-xl text-gray-500 dark:text-slate-300 hover:text-red-500 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors flex items-center gap-1.5 font-bold text-xs shrink-0"
            >
              <RotateCcw size={15} /> Return Product
            </button>
            {/* A new tab while a bill is being made, so its items aren't lost. */}
            <Link
              href="/pos/invoices"
              target={cart.length ? "_blank" : undefined}
              className="p-2.5 border border-gray-200 dark:border-white/10 rounded-xl text-gray-500 dark:text-slate-300 hover:text-[#f58220] hover:bg-gray-50 dark:hover:bg-white/5 transition-colors flex items-center gap-1.5 font-bold text-xs shrink-0"
            >
              <History size={15} /> Bill History
            </Link>
            <button onClick={fetchProducts} className="p-2.5 border border-gray-200 dark:border-white/10 rounded-xl text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors shrink-0">
              <RefreshCw size={15} className={productsLoading ? "animate-spin" : ""} />
            </button>
          </div>
        </div>

        {/* Cart Data Grid */}
        <div className="flex-1 overflow-auto bg-white dark:bg-card border-b border-gray-200 dark:border-white/5">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead className="bg-gray-100 dark:bg-slate-800/50 sticky top-0 z-10 text-gray-500 dark:text-slate-400 border-b border-gray-200 dark:border-white/10">
              <tr>
                <th className="px-3 py-2 font-bold w-12">#</th>
                <th className="px-3 py-2 font-bold">ITEM CODE</th>
                <th className="px-3 py-2 font-bold">ITEM NAME</th>
                <th className="px-3 py-2 font-bold text-center">QTY</th>
                <th className="px-3 py-2 font-bold">UNIT</th>
                <th className="px-3 py-2 font-bold text-right">PRICE/UNIT(₹)<br/><span className="text-[9px] font-normal">Without Tax</span></th>
                <th className="px-3 py-2 font-bold text-right">DISCOUNT(₹)</th>
                <th className="px-3 py-2 font-bold text-right">TAX APPLIED(₹)</th>
                <th className="px-3 py-2 font-bold text-right">TOTAL(₹)</th>
              </tr>
            </thead>
            <tbody>
              {cart.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-gray-400 dark:text-slate-500">
                    <ShoppingBag size={32} strokeWidth={1} className="mx-auto mb-2 opacity-50" />
                    No items in cart. Scan or search to add.
                  </td>
                </tr>
              ) : (
                cart.map((item, idx) => {
                  // Prices are tax-exclusive (GST is added on top — same as the
                  // Subtotal/Tax rows and the server's checkout maths), so the
                  // row total now agrees with PAYABLE TOTAL.
                  const lineGross = item.price * item.quantity;
                  const lineTax = lineGross * ((item.taxPercent || 0) / 100);
                  const lineDisc = (item.itemDiscount || 0) * item.quantity;
                  const lineTotal = lineGross + lineTax - lineDisc;

                  return (
                    <tr key={item.id} onClick={() => setSelectedRowIndex(idx)} className={clsx("border-b border-gray-100 dark:border-white/5 hover:bg-orange-50/50 dark:hover:bg-white/5 transition-colors cursor-pointer group", selectedRowIndex === idx && "bg-orange-100/60 dark:bg-orange-500/20")}>
                      <td className="px-3 py-2.5 font-medium text-gray-500">{idx + 1}</td>
                      <td className="px-3 py-2.5 font-mono text-gray-600 dark:text-slate-300">{item.sku || "—"}</td>
                      <td className="px-3 py-2.5 font-bold text-gray-800 dark:text-white max-w-[220px]">
                        <span className="block truncate">{item.name}</span>
                        {partyType !== "FRANCHISE" && (
                          <span onClick={(e) => e.stopPropagation()}>
                            <LotLineControl
                              productId={productIdOf(item)}
                              lotNumber={item.lotNumber}
                              onOpen={() => { const p = products.find(x => x.id === productIdOf(item)); if (p) setLotPicker({ product: p }); }}
                            />
                          </span>
                        )}
                        {showProfit && <LineProfit line={lineEstimate(idx)} loading={profit.loading} className="block truncate font-normal" />}
                        {showProfit && <LossWarning line={lineEstimate(idx)} />}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-center gap-2">
                          <button onClick={(e) => { e.stopPropagation(); updateQty(item.id, -1); }} className="w-5 h-5 flex items-center justify-center rounded border border-gray-200 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/10">-</button>
                          <span className="font-bold w-6 text-center">{item.quantity}</span>
                          <button onClick={(e) => { e.stopPropagation(); updateQty(item.id, 1); }} className="w-5 h-5 flex items-center justify-center rounded border border-gray-200 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/10">+</button>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-gray-600 dark:text-slate-300">PCS</td>
                      <td className="px-3 py-2.5 text-right font-mono">{item.price.toFixed(2)}</td>
                      <td className="px-3 py-1.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <input
                          key={`${item.id}-${item.quantity}-${item.itemDiscount}`}
                          type="number"
                          min={0}
                          step="0.01"
                          defaultValue={lineDisc ? Number(lineDisc.toFixed(2)) : ""}
                          placeholder="0.00"
                          title="Line discount (₹) — Enter or click away to apply"
                          onFocus={(e) => { setSelectedRowIndex(idx); e.currentTarget.select(); }}
                          onBlur={(e) => {
                            const v = e.currentTarget.value.trim();
                            const next = v === "" ? 0 : Number(v);
                            if (!isNaN(next) && Math.abs(next - lineDisc) > 0.001) setLineDiscount(item.id, next);
                          }}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === "Enter") e.currentTarget.blur();
                          }}
                          className="w-20 text-right font-mono text-xs text-green-600 dark:text-green-400 bg-transparent border border-dashed border-gray-300 dark:border-white/15 hover:border-green-400 focus:border-green-500 focus:bg-white dark:focus:bg-[#13151f] rounded-md px-1.5 py-1 outline-none transition-colors [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-gray-500">{lineTax.toFixed(2)}</td>
                      <td className="px-3 py-2.5 text-right font-bold font-mono text-[#f58220]">{lineTotal.toFixed(2)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Bottom hint */}
        <div className="bg-white dark:bg-card border-t border-gray-100 dark:border-white/5 px-4 py-2 flex items-center gap-4 text-[10px] text-gray-400 dark:text-slate-500 shrink-0">
          <span><kbd className="bg-gray-100 dark:bg-white/5 px-1.5 py-0.5 rounded text-gray-500 dark:text-slate-400 font-mono">ESC</kbd> Clear</span>
          <span><kbd className="bg-gray-100 dark:bg-white/5 px-1.5 py-0.5 rounded text-gray-500 dark:text-slate-400 font-mono">SPACE</kbd> Focus Search</span>
          <span className="ml-auto">{cart.length} items · {fmt(total)}</span>
        </div>
      </div>

      {/* ── RIGHT: Order Panel ─────────────────────────────────────────────── */}
      <div className="flex-1 w-full xl:w-auto bg-white dark:bg-card border-t lg:border-t-0 lg:border-l border-gray-200 dark:border-white/5 flex flex-col overflow-visible xl:overflow-hidden shrink-0 min-w-0">

        {/* Party type tabs */}
        <div className="border-b border-gray-100 dark:border-white/5 px-3 pt-3 pb-0 shrink-0">
          <div className="flex gap-1 bg-gray-100 dark:bg-white/5 p-1 rounded-xl">
            {PARTY_TABS.filter(tab => tab.type !== "WHITE_LABEL" || authUser?.role === "SUPER_ADMIN").map(tab => {
              const Icon = tab.icon;
              const active = partyOption === tab.type;
              return (
                <button
                  key={tab.type}
                  onClick={() => { setPartyType(basePartyType(tab.type)); setPickedOption(tab.type); setSelectedParty(null); setPartySearch(""); setPartyResults([]); setCart([]); }}
                  style={active ? { background: BRAND_ORANGE } : {}}
                  className={clsx(
                    "flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-[11px] font-semibold transition-all",
                    active ? "text-white shadow-sm" : "text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-white"
                  )}
                >
                  <Icon size={12} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Party search */}
        <div className="px-3 py-2.5 border-b border-gray-100 dark:border-white/5 shrink-0" ref={partyDropRef}>
          {selectedParty ? (
            <div className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 border dark:bg-orange-500/10 dark:border-orange-500/20" style={{ background: "#fff8f2", borderColor: "#f9c89a" }}>
              <div className="w-8 h-8 text-white rounded-lg flex items-center justify-center font-bold text-sm shrink-0" style={{ background: BRAND_ORANGE }}>
                {selectedParty.name?.[0]?.toUpperCase() || "?"}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-gray-800 dark:text-white truncate">{selectedParty.name}</p>
                <p className="text-[10px]" style={{ color: BRAND_ORANGE }}>{selectedParty.phone || selectedParty.contactNum || selectedParty.location || partyType}</p>
              </div>
              <button onClick={() => { setSelectedParty(null); setPartySearch(""); }} className="text-gray-400 hover:text-red-500 transition-colors">
                <X size={14} />
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
            <div className="flex-1 min-w-0">
            <SearchAutocomplete<any>
              id="pos-party-search"
              label={`Search ${activeTab.label}`}
              placeholder={`Search ${activeTab.label} name or phone...`}
              minChars={0}
              value={partySearch}
              onFocus={() => setShowPartyDrop(true)}
              onInputChange={text => { setPartySearch(text); setShowPartyDrop(true); }}
              onClear={() => { setPartySearch(""); setSelectedParty(null); }}
              options={partyResults}
              loading={partyLoading}
              getOptionKey={p => p.id}
              inputClassName="bg-gray-50 rounded-xl text-xs focus:border-blue-500"
              // Stores the party record (database id), not just the typed name.
              onSelect={p => { setSelectedParty(p); setPartySearch(p.name); setShowPartyDrop(false); setPartyResults([]); }}
              renderOption={p => (
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 bg-gray-100 dark:bg-white/5 rounded-lg flex items-center justify-center font-semibold text-xs text-gray-600 dark:text-slate-300 shrink-0">
                    {p.name?.[0]?.toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-gray-800 dark:text-white truncate">{p.name}</p>
                    <p className="text-[10px] text-gray-400 dark:text-slate-500 truncate">
                      {[p.customerCode || p.dealerCode || p.code, p.phone || p.contactNum || p.location].filter(Boolean).join(" · ") || activeTab.label}
                    </p>
                  </div>
                  {Number(p.balance ?? p.outstanding ?? 0) !== 0 && (
                    <span className="text-[10px] font-semibold text-rose-600 shrink-0">₹{Number(p.balance ?? p.outstanding).toLocaleString("en-IN")}</span>
                  )}
                </div>
              )}
              footer={close => (
                <button
                  type="button"
                  onClick={() => { close(); openAddParty(); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#f58220] dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-500/10"
                >
                  <span className="w-5 h-5 rounded-full bg-orange-100 dark:bg-orange-500/20 flex items-center justify-center shrink-0">
                    <Plus size={12} />
                  </span>
                  Add {activeTab.label}
                  {partySearch.trim() && <span className="font-normal text-gray-400 dark:text-slate-500 truncate">“{partySearch.trim()}”</span>}
                </button>
              )}
            />
            </div>
            <button
              type="button"
              onClick={openAddParty}
              className="shrink-0 flex items-center gap-1 px-3 rounded-xl text-xs font-bold text-[#f58220] border border-orange-300 dark:border-orange-500/30 bg-orange-50 dark:bg-orange-500/10 hover:bg-orange-100 dark:hover:bg-orange-500/20"
            >
              <Plus size={14} /> New {activeTab.label}
            </button>
            </div>
          )}
        </div>

        {/* Billing panel */}
        <div className="border-t border-gray-100 dark:border-white/5 px-4 py-3 space-y-3 bg-gray-50/60 dark:bg-white/[0.02] xl:flex-1 xl:min-h-0 xl:overflow-y-auto">

          {/* Totals */}
          <div className="bg-white dark:bg-[#13151f] border border-gray-100 dark:border-white/10 rounded-xl px-3 py-2.5 space-y-1.5">
            <div className="flex justify-between text-xs text-gray-500 dark:text-slate-400">
              <span className="flex items-center gap-1"><Percent size={10} className="text-blue-500" /> Subtotal</span>
              <span className="font-medium text-gray-700 dark:text-slate-200">{fmt(subtotal)}</span>
            </div>
            <div className="flex justify-between text-xs text-gray-500 dark:text-slate-400">
              <span className="flex items-center gap-1"><Percent size={10} className="text-blue-500" /> Tax (GST)</span>
              <span className="font-medium text-gray-700 dark:text-slate-200">{fmt(gst)}</span>
            </div>
            {productDiscounts > 0 && (
              <div className="flex justify-between text-xs text-green-600 dark:text-green-400">
                <span className="flex items-center gap-1"><Tag size={10} className="text-green-500" /> Product Discounts</span>
                <span className="font-medium">-{fmt(productDiscounts)}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-slate-400"><Tag size={10} className="text-green-500" /> Discount</span>
              <div className="relative w-24">
                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 dark:text-slate-500">₹</span>
                <input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={discount}
                  onChange={e => setDiscount(e.target.value)}
                  className="w-full bg-gray-50 dark:bg-white/5 border border-gray-100 dark:border-white/10 rounded-lg pl-5 pr-2 py-1 text-xs font-semibold text-right outline-none focus:border-blue-400 transition-colors text-gray-800 dark:text-white"
                />
              </div>
            </div>
            {partyType === "FRANCHISE" && discAmt > 0 && (
              <p className="text-[10px] text-amber-600 dark:text-amber-400 leading-snug">
                Discount is not applied to Franchise credit orders — this order will be billed at full price.
              </p>
            )}
            {partyType === "FRANCHISE" && (
              <p className="text-[10px] text-gray-400 dark:text-slate-500 leading-snug">
                A delivery charge is added by the system for Franchise orders and isn't reflected in the total above until confirmed.
              </p>
            )}
            {Math.abs(roundOff) > 0.001 && (
              <div className="flex justify-between items-center text-xs text-gray-500 dark:text-slate-400">
                <span className="flex items-center gap-1">Round Off</span>
                <span className="font-medium">{roundOff > 0 ? "+" : ""}{roundOff.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between items-center pt-2 border-t border-gray-100 dark:border-white/10">
              <span className="text-sm font-bold text-gray-700 dark:text-slate-200">TOTAL</span>
              <span className="text-3xl font-black text-gray-900 dark:text-white">{fmt(total)}</span>
            </div>
            {showProfit && cart.length > 0 && (
              <div className="pt-1.5">
                <button
                  type="button"
                  onClick={() => setProfitOpen(o => !o)}
                  className="w-full flex justify-between items-center text-[11px] font-semibold text-gray-500 dark:text-slate-400 cursor-pointer"
                  aria-expanded={profitOpen}
                >
                  <span>Est. profit (excl. GST) {profitOpen ? "▴" : "▾"}</span>
                  {profit.estimate ? (
                    <span className={toneOf(profit.estimate.summary.status)}>
                      {profit.estimate.summary.profit == null ? "Cost unavailable"
                        : `${signedMoney(profit.estimate.summary.profit)}${profit.estimate.summary.marginPct != null ? ` (${profit.estimate.summary.marginPct}%)` : ""}`}
                    </span>
                  ) : <span className="text-gray-400">{profit.loading ? "…" : "—"}</span>}
                </button>
                {profitOpen && (
                  <div className="mt-1.5">
                    <ProfitSummaryPanel summary={profit.estimate?.summary} loading={profit.loading} error={profit.error} title="Estimated Bill Profit / Loss" compact />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Payment modes */}
          <div className="grid grid-cols-3 gap-2">
            {(["CASH", "UPI", "CARD"] as const).map(mode => {
              const Icon = mode === "CASH" ? Banknote : mode === "UPI" ? QrCode : CreditCard;
              const active = payMode === mode;
              return (
                <button
                  key={mode}
                  onClick={() => setPayMode(mode)}
                  className={clsx(
                    "flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-semibold transition-all",
                    active
                      ? mode === "CASH" ? "bg-green-500 text-white border-green-500"
                        : mode === "UPI" ? "bg-blue-500 text-white border-blue-500"
                          : "bg-violet-500 text-white border-violet-500"
                      : "bg-white dark:bg-white/5 text-gray-500 dark:text-slate-300 border-gray-200 dark:border-white/10 hover:border-gray-300 dark:hover:border-white/20"
                  )}
                >
                  <Icon size={16} />
                  {mode}
                </button>
              );
            })}
          </div>

          {/* Amount received → change to return, or balance receivable */}
          {partyType !== "FRANCHISE" && (
            <div className="space-y-2">
              <label htmlFor="pos-received" className="block text-xs font-semibold text-gray-600 dark:text-slate-300">
                {payMode === "CASH" ? "Cash received" : `Received by ${payMode}`}
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500 text-lg font-semibold">₹</span>
                <input
                  id="pos-received"
                  type="number"
                  min="0"
                  placeholder="0"
                  value={paidAmount}
                  onChange={e => setPaidAmount(e.target.value)}
                  className="w-full bg-white dark:bg-[#13151f] border border-gray-300 dark:border-white/10 rounded-xl pl-8 pr-3 py-2.5 text-xl font-bold outline-none focus:border-blue-500 transition-colors text-gray-800 dark:text-white"
                />
              </div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => setPaidExact(true)} disabled={!cart.length} aria-pressed={paidExact} className={clsx(quickCash, paidExact && "!bg-blue-600 !text-white !border-blue-600")}>Exact</button>
                {payMode === "CASH" && [100, 200, 500].map(note => (
                  <button key={note} type="button" disabled={!cart.length} onClick={() => setPaidAmount(String((paidExact ? 0 : received) + note))} className={quickCash}>+₹{note}</button>
                ))}
                <button type="button" onClick={() => setPaidAmount("")} disabled={!paidAmount} className={quickCash}>Clear</button>
              </div>
            </div>
          )}

          {/* Account the money goes into: picked by the payment mode, one line unless changed */}
          {accountId && !accountOpen ? (
            <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-slate-400">
              <span className="truncate">Money goes to <b className="text-gray-700 dark:text-slate-200">{accounts.find(a => a.id === accountId)?.name || "—"}</b></span>
              <button type="button" onClick={() => setAccountOpen(true)} className="shrink-0 font-semibold text-blue-600 dark:text-blue-400">Change</button>
            </div>
          ) : (
          <div>
            <div className="flex items-center justify-between mb-1">
              <p className="text-[10px] font-medium text-gray-400 dark:text-slate-500">MONEY GOES TO</p>
              <button
                onClick={() => fetchAccounts()}
                className="text-[10px] text-blue-600 dark:text-blue-400 hover:text-blue-700 font-medium cursor-pointer"
              >
                Refresh
              </button>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={accountId}
                onChange={e => {
                  setAccountId(e.target.value);
                  setAccountOpen(false);
                  const acc = accounts.find(a => a.id === e.target.value);
                  if (acc?.type === "CASH") setPayMode("CASH");
                  else if (acc?.type === "UPI") setPayMode("UPI");
                  else if (acc?.type === "BANK") setPayMode("CARD");
                }}
                className="flex-1 min-w-0 bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-medium text-gray-700 dark:text-slate-200 outline-none focus:border-blue-500 transition-colors"
              >
                {(() => {
                  const targetType = payMode === "CASH" ? "CASH" : payMode === "UPI" ? "UPI" : "BANK";
                  const filteredAccounts = accounts.filter(a => a.type === targetType);
                  if (accounts.length === 0) return <option value="">No accounts — set up in Finance</option>;
                  if (filteredAccounts.length === 0) return <option value="">No {payMode} accounts available</option>;
                  return filteredAccounts.map(a => <option key={a.id} value={a.id} className="dark:bg-card">{a.name} ({a.type}) · ₹{a.balance?.toLocaleString()}</option>);
                })()}
              </select>
              <button
                type="button"
                onClick={() => setShowAddAccountModal(true)}
                className="p-2 bg-[#f58220] hover:bg-[#e8740e] text-white rounded-xl transition-all shadow-2xs shrink-0 flex items-center justify-center cursor-pointer"
                title="Add New Source Account"
              >
                <Plus size={16} />
              </button>
            </div>
          </div>
          )}

        </div>

        {/* Balance and Save stay in view while the panel above scrolls */}
        <div className="border-t border-gray-200 dark:border-white/10 px-4 py-3 space-y-2 shrink-0">
          {partyType !== "FRANCHISE" && cart.length > 0 && received > 0 && (
            <div role="status" className={clsx(
              "rounded-xl px-3 py-2 border",
              receivable > 0 ? "bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20 text-rose-700 dark:text-rose-400"
                : "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400"
            )}>
              <div className="flex justify-between items-center">
                <span className="text-sm font-semibold">{receivable > 0 ? "Receivable" : changeDue > 0 ? "Return to customer" : "Fully paid"}</span>
                <span className="text-2xl font-black">{fmt(receivable > 0 ? receivable : changeDue)}</span>
              </div>
              {receivable > 0 && (
                <p className="text-[11px] mt-0.5">
                  {selectedParty ? `Will be saved as due from ${selectedParty.name}.` : "Select or add the customer to save this balance."}
                </p>
              )}
            </div>
          )}
          <button
            onClick={() => handleCheckout()}
            disabled={cart.length === 0 || loading || !accountId}
            className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 py-3 pr-12 pl-4 rounded-xl text-base font-bold transition-colors"
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : <Printer size={18} />}
            <span>Save & Print Bill</span>
          </button>
          <button
            onClick={openCreditModal}
            disabled={cart.length === 0 || loading}
            className="w-full bg-gray-100 dark:bg-white/5 hover:bg-gray-200 dark:hover:bg-white/10 text-gray-700 dark:text-slate-300 disabled:opacity-50 py-2 rounded-lg text-xs font-semibold transition-colors"
          >
            Pay Later / Credit
          </button>
        </div>
      </div>

      {/* ── Quick-add Customer / Dealer ── */}
      <QuickPartyModal
        isOpen={showAddParty}
        onClose={() => { setShowAddParty(false); setAddPartySeed(undefined); }}
        label={activeTab.label}
        seed={addPartySeed}
        findByPhone={findPartyByPhone}
        cannotUse={cannotUseParty}
        onUseExisting={pickParty}
        onSave={saveNewParty}
      />

      {/* ── Other / Credit Payments [Ctrl+M] ── */}
      <Modal
        isOpen={showCreditModal}
        onClose={() => !loading && setShowCreditModal(false)}
        title="Credit / Part Payment"
        size="sm"
        footer={(() => {
          const paid = Math.max(0, Number(creditPaidNow) || 0);
          const invalid = paid > total || (paid > 0 && !accountId);
          return (
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowCreditModal(false)}
                disabled={loading}
                className="px-4 py-2 text-sm font-semibold text-gray-600 dark:text-slate-300 border border-gray-200 dark:border-white/10 rounded-xl hover:bg-gray-50 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                onClick={() => handleCheckout({ paidNow: paid })}
                disabled={loading || invalid}
                className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#f58220] hover:bg-[#e8740e] rounded-xl disabled:opacity-50"
              >
                {loading && <Loader2 size={14} className="animate-spin" />}
                {paid >= total ? "Save (Fully Paid)" : "Save Credit Bill"}
              </button>
            </div>
          );
        })()}
      >
        {(() => {
          const paid = Math.max(0, Number(creditPaidNow) || 0);
          const due = Math.max(0, total - paid);
          return (
            <div className="space-y-4">
              <div className="rounded-xl border border-orange-200 dark:border-orange-500/20 bg-orange-50/60 dark:bg-orange-500/5 px-3 py-2.5">
                <p className="text-[11px] text-gray-500 dark:text-slate-400">{partyType === "DEALER" ? "Dealer" : "Customer"}</p>
                <p className="text-sm font-semibold text-gray-900 dark:text-white">{selectedParty?.name}</p>
                <p className="text-[11px] text-gray-500 dark:text-slate-400">{selectedParty?.phone || selectedParty?.contactNum || ""}</p>
              </div>

              <div className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-slate-400">Bill Total</span>
                <span className="font-bold font-mono text-gray-900 dark:text-white">{fmt(total)}</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-500 dark:text-slate-400 mb-1.5">Amount received now (optional)</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">₹</span>
                  <input
                    type="number"
                    min={0}
                    max={total}
                    autoFocus
                    placeholder="0"
                    value={creditPaidNow}
                    onChange={e => setCreditPaidNow(e.target.value)}
                    onKeyDown={e => e.stopPropagation()}
                    className="w-full border border-gray-300 dark:border-white/10 rounded-xl pl-7 pr-3 py-2 text-sm font-semibold outline-none focus:border-orange-400 bg-white dark:bg-[#13151f] text-gray-800 dark:text-white"
                  />
                </div>
                {paid > total && <p className="text-[11px] text-red-500 mt-1">Cannot exceed the bill total.</p>}
                {paid > 0 && (
                  <p className="text-[11px] text-gray-500 dark:text-slate-400 mt-1">
                    Collected via <b>{payMode}</b> into {accounts.find(a => a.id === accountId)?.name || <span className="text-red-500">no account selected</span>}.
                  </p>
                )}
              </div>

              <div className="flex justify-between items-center pt-3 border-t border-gray-100 dark:border-white/10">
                <span className="text-sm font-semibold text-gray-700 dark:text-slate-200">Balance on credit</span>
                <span className="text-lg font-bold font-mono text-rose-600 dark:text-rose-400">{fmt(due)}</span>
              </div>
              <p className="text-[11px] text-gray-400 dark:text-slate-500 leading-snug">
                The invoice is saved as {paid === 0 ? "Unpaid" : paid >= total ? "Paid" : "Partially Paid"}. Collect the balance later from Sales → Payments.
              </p>
            </div>
          );
        })()}
      </Modal>

      {showScanner && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 animate-in fade-in duration-300">
          <div className="bg-slate-900 border border-slate-800 w-full max-w-lg rounded-[2.5rem] overflow-hidden shadow-2xl relative animate-in zoom-in-95 duration-300 p-8 text-white space-y-6">
            <button
              onClick={() => setShowScanner(false)}
              className="absolute top-6 right-6 p-2 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
            >
              <X size={20} />
            </button>

            <div className="text-center">
              <div className="flex items-center justify-center gap-2 mb-1">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping shrink-0" />
                <h3 className="text-xl font-black tracking-tight uppercase">POS Barcode Scanner</h3>
              </div>
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">Simulated camera laser decoder</p>
            </div>

            {!scannedProduct ? (
              <div className="relative h-48 bg-slate-950 border border-slate-800 rounded-3xl overflow-hidden flex flex-col items-center justify-center">
                <div className="absolute inset-x-0 h-0.5 bg-red-500 shadow-[0_0_8px_#ef4444] animate-[posScan_2s_ease-in-out_infinite] z-20" />
                <div className="absolute top-6 left-6.5 w-4 h-4 border-t-2 border-l-2 border-red-500 rounded-tl" />
                <div className="absolute top-6 right-6 w-4 h-4 border-t-2 border-r-2 border-red-500 rounded-tr" />
                <div className="absolute bottom-6 left-6.5 w-4 h-4 border-b-2 border-l-2 border-red-500 rounded-bl" />
                <div className="absolute bottom-6 right-6 w-4 h-4 border-b-2 border-r-2 border-red-500 rounded-br" />

                {isScanProcessing ? (
                  <div className="text-center space-y-3 z-10">
                    <div className="w-6 h-6 border-2 border-red-500 border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className="text-[10px] font-black text-red-500 uppercase tracking-widest">Decoding UPC barcode...</p>
                  </div>
                ) : (
                  <div className="text-center space-y-2 z-10">
                    <Barcode size={40} className="text-slate-700 animate-pulse mx-auto" />
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Align product UPC under laser line</p>
                  </div>
                )}
                <style dangerouslySetInnerHTML={{
                  __html: `
                    @keyframes posScan {
                      0% { top: 10%; }
                      50% { top: 90%; }
                      100% { top: 10%; }
                    }
                  `}} />
              </div>
            ) : (
              <div className="bg-slate-950 border border-emerald-500/20 p-6 rounded-3xl text-center space-y-4 animate-in zoom-in-95 duration-200">
                <div className="w-12 h-12 bg-emerald-500/10 text-emerald-500 rounded-full flex items-center justify-center mx-auto">
                  <div className="w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center text-white font-bold text-sm">✓</div>
                </div>
                <div>
                  <p className="text-[9px] font-black text-emerald-500 uppercase tracking-[0.2em] mb-1">Product Decoded</p>
                  <h4 className="text-lg font-black text-white uppercase">{scannedProduct.name}</h4>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-1">Price: {posPriceLabel(scannedProduct).label} · Stock: {scannedProduct.stock ?? "N/A"}</p>
                </div>
              </div>
            )}

            {!scannedProduct && (
              <div className="space-y-3">
                <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest block">Simulate product scans:</label>
                <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto">
                  {products.slice(0, 8).map(p => (
                    <button
                      key={p.id}
                      onClick={() => {
                        setIsScanProcessing(true);
                        setTimeout(() => {
                          setIsScanProcessing(false);
                          setScannedProduct(p);
                          toast.success(`Scanned: ${p.name}`);
                        }, 850);
                      }}
                      className="text-left px-3 py-2 bg-slate-950 hover:bg-slate-800 border border-slate-800 rounded-xl text-[10px] font-bold truncate uppercase transition-colors"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {scannedProduct && (
              <div className="flex gap-3">
                <button
                  onClick={() => setScannedProduct(null)}
                  className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 rounded-2xl text-[10px] font-black uppercase text-slate-300"
                >
                  Scan Another
                </button>
                <button
                  onClick={() => {
                    addToCart(scannedProduct);
                    setShowScanner(false);
                  }}
                  className="flex-1 py-3 bg-[#f58220] rounded-2xl text-[10px] font-black uppercase text-white hover:opacity-90"
                >
                  Add to Cart
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Financial Account Full-Height Side Panel */}
      {showAddAccountModal && typeof window !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[9999] flex justify-end">
          {/* Backdrop Overlay */}
          <div 
            className="absolute inset-0 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => setShowAddAccountModal(false)}
          />

          {/* Full-Height Right Side Panel */}
          <div className="relative w-full max-w-md bg-white dark:bg-[#020617] h-full shadow-2xl border-l border-slate-100 dark:border-slate-800 flex flex-col z-10 animate-in slide-in-from-right duration-300">
            {/* Panel Header */}
            <div className="px-6 py-5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white uppercase tracking-tight">CREATE FINANCIAL ACCOUNT</h2>
                <p className="text-xs font-semibold text-slate-400 mt-0.5">Add a new payment account for Counter Billing</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddAccountModal(false)}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-400 dark:text-slate-500 transition-all cursor-pointer"
                title="Close Panel"
              >
                <X size={20} />
              </button>
            </div>

            {/* Panel Body Form */}
            <form onSubmit={handleCreateAccount} className="flex-1 flex flex-col justify-between p-6 overflow-y-auto">
              <div className="space-y-6">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    Account Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Counter Cash Box, HDFC Bank"
                    value={newAccName}
                    onChange={e => setNewAccName(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-[#f58220] transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    Account Type
                  </label>
                  <select
                    value={newAccType}
                    onChange={e => setNewAccType(e.target.value as any)}
                    className="w-full bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-[#f58220] transition-colors cursor-pointer"
                  >
                    <option value="CASH">CASH</option>
                    <option value="BANK">BANK</option>
                    <option value="UPI">UPI</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    Opening Balance (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={newAccBalance}
                    onChange={e => setNewAccBalance(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-[#f58220] transition-colors"
                  />
                </div>
              </div>

              {/* Panel Footer */}
              <div className="flex items-center justify-end gap-3 pt-6 border-t border-slate-100 dark:border-slate-800 mt-6">
                <button
                  type="button"
                  onClick={() => setShowAddAccountModal(false)}
                  className="px-6 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingAccount}
                  className="px-6 py-3 bg-[#f58220] hover:bg-[#e8740e] text-white text-xs font-bold rounded-xl transition-all shadow-2xs cursor-pointer"
                >
                  {creatingAccount ? "Saving..." : "Save Account"}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* ── Return Product / Sale Modal ── */}
      {showReturnModal && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg bg-white dark:bg-card rounded-2xl shadow-2xl border border-gray-200 dark:border-white/10 overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]">
            
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-gray-100 dark:border-white/5 flex items-start justify-between bg-gray-50/50 dark:bg-white/[0.02]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 dark:bg-orange-500/10 flex items-center justify-center text-[#f58220] shrink-0 border border-orange-200/50 dark:border-orange-500/20">
                  <RotateCcw size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white">
                    Return Sale
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                    Enter or search the Sale Invoice Number to process a return.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowReturnModal(false)}
                className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1">
              {/* Search input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-700 dark:text-slate-300">
                  Sale Invoice / Bill Number
                </label>
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                  <input aria-label="Search by Invoice # (e.g. POS-2026-00001, SO-001) or Party Name"
                    type="text"
                    autoFocus
                    placeholder="Search by Invoice # (e.g. POS-2026-00001, SO-001) or Party Name..."
                    value={returnSearchQuery}
                    onChange={(e) => handleReturnSearchChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (selectedReturnInvoice) {
                          handleProceedToReturn();
                        } else {
                          searchReturnInvoices(returnSearchQuery);
                        }
                      }
                    }}
                    className="w-full pl-10 pr-9 py-2.5 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl text-xs font-medium text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-slate-500 outline-none focus:border-[#f58220] transition-colors"
                  />
                  {returnSearchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setReturnSearchQuery("");
                        setReturnSearchResults([]);
                        setSelectedReturnInvoice(null);
                        setReturnSearchError("");
                        setReturnSearchFailed([]);
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 p-0.5"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Status / Loading / Error indicator */}
              {returnSearching && (
                <div className="flex items-center justify-center gap-2 py-6 text-xs text-gray-500 dark:text-slate-400">
                  <RefreshCw className="animate-spin text-[#f58220]" size={16} />
                  <span>Searching active sales records...</span>
                </div>
              )}

              {!returnSearching && (
                <LoadErrorNotice
                  failed={returnSearchFailed}
                  onRetry={() => searchReturnInvoices(returnSearchQuery)}
                  detail="The invoice may exist there. Try again."
                />
              )}

              {returnSearchError && !returnSearching && (
                <div className="p-3 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 rounded-xl flex items-center gap-2.5 text-xs text-rose-600 dark:text-rose-400">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>{returnSearchError}</span>
                </div>
              )}

              {/* Search Results List */}
              {returnSearchResults.length > 0 && !returnSearching && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider">
                    Matching Invoices ({returnSearchResults.length})
                  </p>
                  <div className="space-y-2 max-h-60 overflow-y-auto custom-scrollbar pr-1">
                    {returnSearchResults.map((inv) => {
                      const isSelected = selectedReturnInvoice?.id === inv.id;
                      return (
                        <div
                          key={inv.id}
                          onClick={() => setSelectedReturnInvoice(inv)}
                          className={clsx(
                            "p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3",
                            isSelected
                              ? "bg-orange-50/80 dark:bg-orange-500/10 border-[#f58220] shadow-2xs"
                              : "bg-white dark:bg-card border-gray-200 dark:border-white/10 hover:border-orange-300 dark:hover:border-white/20 hover:bg-gray-50/60 dark:hover:bg-white/[0.02]"
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-bold text-[#f58220]">
                                #{inv.orderNumber}
                              </span>
                              <span className={clsx(
                                "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase",
                                inv.partyType === "DEALER"
                                  ? "bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-500/20"
                                  : inv.partyType === "FRANCHISE"
                                  ? "bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20"
                                  : "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20"
                              )}>
                                {inv.partyType}
                              </span>
                              <span className="text-[11px] text-gray-400 dark:text-slate-500">
                                {formatDate(inv.createdAt)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-1 text-xs">
                              <span className="font-semibold text-gray-800 dark:text-slate-200 truncate">
                                {inv.partyName}
                              </span>
                              <span className="font-mono font-bold text-gray-900 dark:text-white shrink-0">
                                ₹{inv.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </span>
                            </div>
                          </div>

                          <div className={clsx(
                            "w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors",
                            isSelected
                              ? "border-[#f58220] bg-[#f58220] text-white"
                              : "border-gray-300 dark:border-white/20 text-transparent"
                          )}>
                            <CheckCircle2 size={14} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Selected Invoice Details Callout */}
              {selectedReturnInvoice && (
                <div className="p-3.5 bg-gray-50 dark:bg-white/[0.02] border border-gray-200 dark:border-white/10 rounded-xl space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-500 dark:text-slate-400">Selected Invoice:</span>
                    <span className="font-mono font-bold text-gray-900 dark:text-white">#{selectedReturnInvoice.orderNumber}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-500 dark:text-slate-400">Billed Party:</span>
                    <span className="font-semibold text-gray-800 dark:text-slate-200">{selectedReturnInvoice.partyName} ({selectedReturnInvoice.partyType})</span>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1.5 border-t border-gray-200/60 dark:border-white/5">
                    <span className="text-gray-500 dark:text-slate-400">Bill Amount:</span>
                    <span className="font-mono font-bold text-[#f58220]">₹{selectedReturnInvoice.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 sm:px-6 py-4 border-t border-gray-100 dark:border-white/5 bg-gray-50/50 dark:bg-white/[0.02] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowReturnModal(false)}
                className="px-4 py-2.5 text-xs font-bold text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-white/5 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleProceedToReturn}
                disabled={!selectedReturnInvoice}
                className="px-5 py-2.5 bg-[#f58220] hover:bg-[#e8740e] disabled:bg-gray-200 dark:disabled:bg-white/10 disabled:text-gray-400 text-white text-xs font-bold rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                <span>Continue to Return</span>
                <ArrowRight size={14} />
              </button>
            </div>

          </div>
        </div>,
        document.body
      )}

      {lotPicker && (
        <LotSelector
          open
          onClose={() => setLotPicker(null)}
          productId={lotPicker.product.id}
          productName={lotPicker.product.name}
          price={getPrice(lotPicker.product, partyOption)}
          franchiseId={(authUser as any)?.franchiseId || undefined}
          quantity={Math.max(1, cart.filter(i => productIdOf(i) === lotPicker.product.id).reduce((s, i) => s + i.quantity, 0))}
          initial={Object.fromEntries(cart.filter(i => productIdOf(i) === lotPicker.product.id && i.lotId).map(i => [i.lotId as string, i.quantity]))}
          showCost={showProfit}
          onLoaded={(lots) => { lotOptionsRef.current[lotPicker.product.id] = lots; }}
          onApply={applyPosLots}
          onUseStandard={() => {
            const p = lotPicker.product;
            setLotPicker(null);
            if (!cart.some(i => productIdOf(i) === p.id && i.lotId)) addStandardToCart(p);
          }}
        />
      )}
    </div>
  );
}



