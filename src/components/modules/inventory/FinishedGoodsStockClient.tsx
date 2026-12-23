"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import {
  Package, Search, RefreshCw, Send, Building2, CheckCircle2, Filter, Upload, Download, Edit2, UploadCloud, Loader2, X, ChevronRight
} from "lucide-react";
import { clsx } from "clsx";
import {
  productsFullApi, franchiseProductRequestsApi,
  franchiseOrdersApi, franchiseApi, rawMaterialsApi, InventoryDemandItem, recallApi, lotPricingApi
} from "@/lib/api";
import { formatINR, SKU_PRICE_FIELDS } from "@/lib/lot-pricing";
import { toast } from "react-hot-toast";
import FinishedGoodsSummary, { StockFilter } from "./FinishedGoodsSummary";
import ProductDemandDrawer from "./ProductDemandDrawer";
import BranchStockDrawer from "./BranchStockDrawer";
import MinimizedImportWidget from "./MinimizedImportWidget";
import FinishedGoodsLotsPanel from "./FinishedGoodsLotsPanel";
import { Modal } from "@/components/ui/Modal";
import { variantLabel } from "@/lib/product-variant-label";
import {
  FinishedGoodImportRow, IMPORT_PRICE_COLUMNS, IMPORT_TEMPLATE_HEADERS,
  parseFinishedGoodsRow, previewSkus, toImportPayload
} from "@/lib/finished-goods-import";
import { useFinishedGoodsLowStock, FinishedGoodsLowStockNotice, FinishedGoodsStockBadge } from './FinishedGoodsLowStockSettings';
import { finishedGoodsStockStatus } from '@/lib/finished-goods-stock';

// HQ is now the explicit Franchise.isHQ field, not an id/name guess — a
// franchise named anything (e.g. "Default") is HQ iff isHQ is true.
// A null/undefined franchiseId is the backend's own convention for an
// HQ-scoped item (see InventoryService.createItem: "no franchiseId given
// at all — historically treated as an HQ-scoped item"), so it must count
// as HQ here too — otherwise HQ-scoped stock falls into the "branch" bucket
// and shows up as Branch Holdings instead of HQ Available.
const isHqFranchise = (franchiseId: string | undefined | null, franchises: any[]) =>
  !franchiseId || !!franchises.find((f) => f.id === franchiseId)?.isHQ;

// Product (the recipe/catalog master) and InventoryItem (the actual stock
// ledger, credited by packaging/production) aren't linked by a foreign key.
// Matching is intentionally exact (not a SKU/name prefix match): a packaged
// retail variant's SKU is derived from the master's SKU with a pack-size
// suffix appended, so a prefix match would fold a differently-unit'd
// variant's stock (e.g. 10 packets) into the master's own total (e.g. KG),
// producing a number that looks plausible but mixes two units together.
// Net effect: a packaged variant that has no Product catalog row of its own
// (the normal case today) won't appear on this screen at all — that's a
// real gap, not silently patched over here.
function matchesProduct(item: { sku?: string; name?: string }, prod: { sku?: string; name?: string }): boolean {
  const itemSku = item.sku?.toUpperCase() || "";
  const itemName = item.name?.toUpperCase() || "";
  const prodSku = prod.sku?.toUpperCase() || "";
  const prodName = prod.name?.toUpperCase() || "";
  // Once a product has a SKU, match by SKU only — falling back to name
  // would bleed two same-named weight variants (e.g. 500G/250G, distinct
  // SKUs) onto whichever InventoryItem happens to share the name, which is
  // exactly what silently broke the Edit link for bulk-imported variants.
  // Name-only matching stays for the legacy case of a product with no SKU.
  if (prodSku) return itemSku === prodSku;
  if (prodName) return itemName === prodName;
  return false;
}

// Splits one SKU's InventoryItem rows (one per franchise) into HQ vs branch
// holdings. Shared by both Product-backed rows and the InventoryItem-only
// rows below, so a packaged retail variant with no Product catalog entry
// gets the exact same HQ/branch/unit accounting as one that does.
function summarizeStock(matchedItems: any[], franchises: any[]) {
  const hqItems = matchedItems.filter((it) => isHqFranchise(it.franchiseId, franchises));
  const branchItems = matchedItems.filter((it) => !isHqFranchise(it.franchiseId, franchises));
  const hqAvailable = hqItems.reduce((acc: number, it: any) => acc + Number(it.currentStock || 0), 0);
  const totalBranchAvailable = branchItems.reduce((acc: number, it: any) => acc + Number(it.currentStock || 0), 0);

  const branchMap = new Map<string, { franchiseId: string; franchiseName: string; availableQuantity: number; damagedQuantity: number }>();
  branchItems.forEach((it: any) => {
    const fid = it.franchiseId || "UNASSIGNED";
    const fName = franchises.find((f: any) => f.id === fid)?.name || it.franchise?.name || "Unassigned Branch";
    const existing = branchMap.get(fid) || { franchiseId: fid, franchiseName: fName, availableQuantity: 0, damagedQuantity: 0 };
    existing.availableQuantity += Number(it.currentStock || 0);
    branchMap.set(fid, existing);
  });

  return {
    hqAvailable,
    totalBranchAvailable,
    branchStockBreakdown: Array.from(branchMap.values()),
    hqItemId: hqItems[0]?.id as string | undefined,
    hqMinimumStock: hqItems[0]?.minimumStock as number | undefined,
  };
}

type SortKey = "STOCK_HIGH" | "STOCK_LOW" | "NAME" | "DEMAND";
const PAGE_SIZE = 25;
const PRICE_LABELS: Record<string, string> = {
  customerPrice: "Customer", dealerPrice: "Dealer", franchisePrice: "Local Franchise", upcountryFranchisePrice: "Upcountry Franchise",
};
/** Cells stack as "label … value" on a phone and become normal columns from md up. */
const CELL = "flex items-center justify-between gap-4 px-4 py-1.5 md:table-cell md:px-3 md:py-3 md:align-middle";
const CELL_LABEL = "text-xs text-slate-500 md:hidden";
const ROW_BUTTON = "inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:border-slate-400 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-transparent dark:text-slate-200";

export default function FinishedGoodsStockClient() {
  const router = useRouter();
  const { threshold } = useFinishedGoodsLowStock();
  // Finished Goods edit through the Inventory Item Master editor
  // (/inventory/stock/edit -> EditItemForm -> rawMaterialsApi.update), the
  // same full item-master screen Raw Materials uses — not the standalone
  // Product catalog form. hqInventoryItemId is only unset when
  // matchesProduct() (see above) can't find this product's own
  // correctly-scoped InventoryItem yet.
  //
  // That's the normal, expected state for a just-bulk-imported Finished
  // Good: bulk import only creates the Product catalog row (name/SKU/unit/
  // category/tax) — it deliberately never creates stock (see the import
  // comment above), so there's no InventoryItem to open yet. Previously
  // this just refused to edit anything ("no HQ inventory record"), which
  // meant a bulk-imported row could never be corrected before its first
  // production run. Fall back to the Product catalog editor in that case —
  // the one place SKU/name/unit/tax actually live pre-stock. The `inv:`
  // prefix marks a synthetic row with no real Product (see
  // inventoryOnlyItems below); that case has no catalog entry to edit
  // either, so it keeps the original error.
  // A row is editable if it's backed by a Product catalog entry (bulk
  // import always creates one) OR already has an HQ InventoryItem. Only a
  // synthetic `inv:`-prefixed row (an InventoryItem with no Product behind
  // it — see inventoryOnlyItems below) has neither and stays uneditable.
  const isEditable = (item: InventoryDemandItem) =>
    !!item.hqInventoryItemId || (!!item.productId && !item.productId.startsWith("inv:"));

  // Product exists (real catalog row) + InventoryItem exists -> sellable in
  // POS (POS reads Product, and checkout requires a real productId).
  // InventoryItem exists but no Product row -> "inv:"-prefixed synthetic id
  // (see inventoryOnlyItems below) -> real stock, but nothing for POS to
  // sell. Same signal isEditable already relies on, named for what it means
  // here rather than re-deriving the classification a second way.
  const isUncatalogued = (item: InventoryDemandItem) => item.productId.startsWith("inv:");

  const [creatingItemId, setCreatingItemId] = useState<string | null>(null);
  // Table view: product whose production lots are expanded (one at a time).
  const [expandedLotsId, setExpandedLotsId] = useState<string | null>(null);

  // Finished Goods edit through the same Item Master screen
  // (/inventory/stock/edit -> EditItemForm -> rawMaterialsApi.update) Raw
  // Materials already uses — a separate Product-catalog form here would be
  // an inconsistent second editor for the same kind of record. A
  // bulk-imported product has no InventoryItem yet (bulk import only
  // creates the catalog row — see the import comment above), so the first
  // Edit click creates one (0 stock, HQ-scoped, same SKU/name/unit) via the
  // exact endpoint Raw Material creation already uses, then opens it in
  // the real editor — instead of either failing or bouncing to a
  // differently-designed screen.
  const openEditPage = async (item: InventoryDemandItem) => {
    if (item.hqInventoryItemId) {
      router.push(`/inventory/stock/edit?id=${item.hqInventoryItemId}`);
      return;
    }
    if (!item.productId || item.productId.startsWith("inv:")) {
      toast.error("This product has no HQ inventory record yet to edit.");
      return;
    }
    setCreatingItemId(item.productId);
    try {
      const res = await rawMaterialsApi.create({
        name: item.productName,
        sku: item.sku,
        unit: item.unit,
        category: "FINISHED_GOOD",
        initialStock: 0,
      });
      router.push(`/inventory/stock/edit?id=${res.data.id}`);
    } catch (e: any) {
      toast.error(e?.response?.data?.error || "Failed to create the inventory record for this product.");
    } finally {
      setCreatingItemId(null);
    }
  };

  // Reuses the existing Add Product screen/API (productsFullApi.create via
  // AddProductClient) rather than a second creation flow — the sku/name/
  // unit query params tell that screen to lock the SKU to this exact
  // InventoryItem's SKU instead of auto-generating a new one. A locked,
  // matching SKU is what makes ProductService.create's sync (SKU-first
  // match) attach to this existing InventoryItem instead of creating a
  // duplicate — see AddProductClient's lockedSku handling.
  const goToCreateProduct = (item: InventoryDemandItem) => {
    const params = new URLSearchParams({ sku: item.sku, name: item.productName, unit: item.unit });
    router.push(`/products/add?${params.toString()}`);
  };

  const [demandItems, setDemandItems] = useState<InventoryDemandItem[]>([]);
  // Recall-quarantined HQ stock per SKU. HQ Available is physical stock, so
  // it still includes these units — they're shown separately as not saleable.
  // Loaded independently so a failure never affects the stock figures above.
  const [quarantineBySku, setQuarantineBySku] = useState<Record<string, number>>({});
  useEffect(() => {
    recallApi.quarantineSummary()
      .then((res) => {
        const map: Record<string, number> = {};
        for (const q of res.data || []) {
          if (q.franchiseId || !q.sku) continue;
          map[String(q.sku).toUpperCase()] = (map[String(q.sku).toUpperCase()] || 0) + Number(q.quarantinedQty || 0);
        }
        setQuarantineBySku(map);
      })
      .catch(() => {});
  }, []);
  const quarantinedOf = (sku?: string) => (sku ? quarantineBySku[sku.toUpperCase()] || 0 : 0);
  // Product selling prices (Production > Set Price: Customer / Dealer /
  // Franchise, excl. GST) and inventory value at production cost, per SKU.
  // Shared by every lot of the product. Loaded independently, like the
  // quarantine figures, so a failure never affects the stock numbers.
  const [pricingBySku, setPricingBySku] = useState<Record<string, any>>({});
  const [pricingShowCost, setPricingShowCost] = useState(false);
  const loadPricing = useCallback(() => {
    lotPricingApi.listProducts({ location: "HQ" })
      .then((res) => {
        const map: Record<string, any> = {};
        for (const p of res.data?.products || []) map[String(p.sku).toUpperCase()] = p;
        setPricingBySku(map);
        setPricingShowCost(!!res.data?.showCost);
      })
      .catch(() => {});
  }, []);
  const pricingOf = (sku?: string) => (sku ? pricingBySku[sku.toUpperCase()] || null : null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [demandFilter, setDemandFilter] = useState<StockFilter>("ALL");
  const [sortBy, setSortBy] = useState<SortKey>("STOCK_HIGH");
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [searchTerm, demandFilter, sortBy]);

  // Drawer States
  const [selectedDemandProduct, setSelectedDemandProduct] = useState<InventoryDemandItem | null>(null);
  const [selectedBranchProduct, setSelectedBranchProduct] = useState<InventoryDemandItem | null>(null);

  // Excel Bulk Import — goes through the Product catalog (POST
  // /api/products/bulk-import -> ProductService.bulkCreateFinishedGoods),
  // not the Inventory Item Master. That's what natively supports two rows
  // with the same product Name but different Size/Unit as distinct SKUs
  // (FG-IDLI-150G vs FG-IDLI-250G), and it never creates STOCK — this only
  // builds the Finished Good master/catalog (currentStock stays 0; actual
  // stock still only enters via production -> QC -> packaging, or PO ->
  // GRN). Prices are separate from stock: a row that matches an existing
  // product updates its prices (through Set Price on the server), any other
  // row creates the product. A blank price cell never clears a saved price.
  const importFileRef = useRef<HTMLInputElement>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importActionTarget, setImportActionTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setImportActionTarget(document.getElementById("finished-goods-import-action"));
  }, []);

  const [isImportMinimized, setIsImportMinimized] = useState(false);
  const [importRows, setImportRows] = useState<FinishedGoodImportRow[]>([]);
  const importSkus = useMemo(() => previewSkus(importRows), [importRows]);
  const [importInclGst, setImportInclGst] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number; percent: number }>({ current: 0, total: 0, percent: 0 });
  const [importResult, setImportResult] = useState<{ success: number; updated: number; duplicates: number; invalid: number } | null>(null);
  const [importDuplicates, setImportDuplicates] = useState<Array<{ name: string; sku: string; reason: string }>>([]);
  const [importInvalid, setImportInvalid] = useState<Array<{ name: string; reason: string }>>([]);

  const bulkImportButton = (
    <button
              onClick={() => setShowImportModal(true)}
              className="flex h-10 items-center justify-center gap-2 px-4 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 transition-colors cursor-pointer whitespace-nowrap dark:border-white/10 dark:bg-card dark:text-slate-200"
            >
              <Upload size={14} className="shrink-0" />
              <span className="hidden sm:inline">Bulk Import (Excel)</span>
              <span className="sm:hidden">Import</span>
            </button>
  );

  const handleDownloadTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([
      IMPORT_TEMPLATE_HEADERS,
      ["SPICE BLENDS", "IDLI PODI", "150", "G", "5", "62", "70", "", "", "120"],
      ["SPICE BLENDS", "IDLI PODI", "250", "G", "5", "100", "114", "", "", "190"],
      ["COLD PRESSED OILS", "GROUNDNUT OIL", "500", "ML", "5", "100", "120", "", "", "180"],
      ["COLD PRESSED OILS", "GROUNDNUT OIL", "1", "L", "5", "190", "225", "", "", "340"],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Finished Goods");
    XLSX.writeFile(wb, "finished_goods_import_template.xlsx");
  };

  const handleImportFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file later
    if (!file) return;

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: "" });

      if (rows.length === 0) {
        toast.error("No rows found in the file");
        return;
      }

      const parsed = rows.map(parseFinishedGoodsRow);

      setImportRows(parsed);
      setImportResult(null);
      setImportDuplicates([]);
      setImportInvalid([]);
      setShowImportModal(true);
    } catch (err) {
      console.error(err);
      toast.error("Could not read that file — expected .xlsx or .csv");
    }
  };

  const handleConfirmImport = async () => {
    const validRows = importRows.filter(r => !r.error);
    if (validRows.length === 0) return;

    setImporting(true);
    const total = validRows.length;
    setImportProgress({ current: 0, total, percent: 0 });

    const BATCH_SIZE = 15;
    let totalSuccess = 0;
    let totalUpdated = 0;
    let allDuplicates: Array<{ name: string; sku: string; reason: string }> = [];
    let allInvalid: Array<{ name: string; reason: string }> = [];

    try {
      for (let i = 0; i < validRows.length; i += BATCH_SIZE) {
        const batch = validRows.slice(i, i + BATCH_SIZE);
        const res = await productsFullApi.bulkImport(
          batch.map(toImportPayload),
          { channelPricesIncludeGst: importInclGst }
        );
        const data = res.data as { success: number; updated?: unknown[]; duplicates: Array<{ name: string; sku: string; reason: string }>; invalid: Array<{ name: string; reason: string }> };
        totalSuccess += data.success;
        totalUpdated += data.updated?.length || 0;
        allDuplicates = [...allDuplicates, ...(data.duplicates || [])];
        allInvalid = [...allInvalid, ...(data.invalid || [])];

        const current = Math.min(i + batch.length, total);
        const percent = Math.round((current / total) * 100);
        setImportProgress({ current, total, percent });
      }

      setImportResult({ success: totalSuccess, updated: totalUpdated, duplicates: allDuplicates.length, invalid: allInvalid.length });
      setImportDuplicates(allDuplicates);
      setImportInvalid(allInvalid);
      fetchDemandData();
      loadPricing();
    } catch (e: any) {
      toast.error(e?.response?.data?.error || "Bulk import failed");
    } finally {
      setImporting(false);
    }
  };

  const fetchDemandData = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, fprRes, foRes, frRes, iRes] = await Promise.all([
        // stockSource: 'GLOBAL' — Stock Hub needs the full finished-goods
        // catalog regardless of which franchise (if any) stocks each product;
        // without it, a Super Admin's default /api/products call is narrowed
        // to one franchise's inventory and silently drops branch-only items.
        // The backend only honors this for SUPER_ADMIN (checked server-side);
        // per-franchise stock numbers still come entirely from the
        // rawMaterialsApi call below, not from this catalog fetch.
        productsFullApi.getAll({ stockSource: "GLOBAL" }).catch(() => ({ data: [] })),
        franchiseProductRequestsApi.getAll().catch(() => ({ data: [] })),
        franchiseOrdersApi.getAll().catch(() => ({ data: [] })),
        franchiseApi.getAll().catch(() => ({ data: [] })),
        // Real stock ledger (credited by packaging/production) — Product is
        // a catalog/recipe record and does NOT reflect live stock; see
        // matchesProduct() for how these link up.
        rawMaterialsApi.getAll(false, undefined, undefined).catch(() => ({ data: [] })),
      ]);

      const rawProducts: any[] = Array.isArray(pRes?.data) ? pRes.data : [];
      const fprs: any[] = Array.isArray(fprRes?.data) ? fprRes.data : [];
      const fos: any[] = Array.isArray(foRes?.data) ? foRes.data : [];
      const franchises: any[] = Array.isArray(frRes?.data) ? frRes.data : frRes?.data?.franchises || [];
      const allInventoryItems: any[] = Array.isArray(iRes?.data) ? iRes.data : [];
      const inventoryItems = allInventoryItems.filter((it) => it.category === "FINISHED_GOOD");

      // Filter for finished goods
      const finishedProducts = rawProducts.filter(
        (p) => p.category === "FINISHED_GOOD" || p.category === "FINISHED_PRODUCT" || p.category === "FINISHED" || !p.category?.startsWith("RAW_")
      );

      // Build unified demand items matching strictly on Product Master ID
      const items: InventoryDemandItem[] = finishedProducts.map((prod) => {
        const pid = prod.id;

        // 1. Real stock — every InventoryItem row (one per franchise) that
        // matches this product, split into HQ vs branch holdings. This
        // replaces the old logic that summed ProductBatch.quantity (total
        // ever *produced*, not netted against what's since been packaged
        // or shipped) and mislabeled HQ's own production batches as
        // "Branch Holdings" even when nothing was ever transferred out.
        const matchedItems = inventoryItems.filter((it) => matchesProduct(it, prod));
        const { hqAvailable, totalBranchAvailable, branchStockBreakdown, hqItemId, hqMinimumStock } = summarizeStock(matchedItems, franchises);

        // InventoryItem doesn't carry a per-row damaged/expired flag the way
        // ProductBatch did — damaged/expired retail stock would need a
        // per-batch lookup (Expiry Tracking), out of scope for this fix.
        const totalBranchDamaged = 0;

        // 2. Product Requests (FPR)
        const prodFprs = fprs.filter((r: any) => {
          const prods = r.products ?? (r.details as any)?.products ?? [];
          return prods.some((p: any) => p.productId === pid || (!p.productId && !prod.sku && p.productName?.toLowerCase() === prod.name?.toLowerCase()));
        });

        // 3. Supply Orders (FO)
        const prodFos = fos.filter((o: any) => {
          const itemsList = o.items ?? [];
          return itemsList.some((it: any) => it.productId === pid || (!it.productId && !prod.sku && it.product?.name?.toLowerCase() === prod.name?.toLowerCase()));
        });

        // Calculate Demand Buckets without double-counting (using sourceRequestId link)
        let pendingDemandQty = 0;
        let pendingReqCount = 0;
        let approvedDemandQty = 0;
        let approvedOrderCount = 0;
        let reservedStockQty = 0;
        let inTransitStockQty = 0;

        const demandRecords: InventoryDemandItem["demandRecords"] = [];

        // FPR records
        prodFprs.forEach((fpr: any) => {
          const prods = fpr.products ?? (fpr.details as any)?.products ?? [];
          const match = prods.find((p: any) => p.productId === pid || (!p.productId && !prod.sku && p.productName?.toLowerCase() === prod.name?.toLowerCase()));
          if (!match) return;

          const reqQty = Number(match.requestedQuantity || 0);
          const appQty = match.approvedQuantity !== undefined ? Number(match.approvedQuantity) : undefined;
          const reqNum = fpr.requestNumber || `FPR-${String(fpr.id).slice(0, 4).toUpperCase()}`;
          const fName = fpr.franchise?.name || franchises.find((f: any) => f.id === fpr.franchiseId)?.name || "Branch";

          if (fpr.status === "PENDING") {
            pendingDemandQty += reqQty;
            pendingReqCount += 1;
            demandRecords.push({
              recordType: "PRODUCT_REQUEST",
              id: fpr.id,
              referenceNumber: reqNum,
              franchiseId: fpr.franchiseId || "",
              franchiseName: fName,
              quantity: reqQty,
              approvedQuantity: appQty,
              requiredBy: fpr.requiredByDate || fpr.requiredBy || undefined,
              status: fpr.status,
              createdAt: fpr.createdAt || new Date().toISOString(),
            });
          }
        });

        // FO records (Execution / Supply orders)
        prodFos.forEach((fo: any) => {
          const itemsList = fo.items ?? [];
          const match = itemsList.find((it: any) => it.productId === pid || (!it.productId && !prod.sku && it.product?.name?.toLowerCase() === prod.name?.toLowerCase()));
          if (!match) return;

          const qty = Number(match.quantity || 0);
          const foNum = fo.orderNumber || `FO-${String(fo.id).slice(0, 4).toUpperCase()}`;
          const fName = fo.franchise?.name || franchises.find((f: any) => f.id === fo.franchiseId)?.name || "Branch";

          // If independent FO (without sourceRequestId) and PENDING, add to pending demand
          if (fo.status === "PENDING" && !fo.sourceRequestId) {
            pendingDemandQty += qty;
            pendingReqCount += 1;
          } else if (fo.status === "APPROVED") {
            approvedDemandQty += qty;
            approvedOrderCount += 1;
          } else if (fo.status === "PROCESSING" || fo.status === "IN_PRODUCTION") {
            reservedStockQty += qty;
          } else if (fo.status === "DISPATCHED") {
            inTransitStockQty += qty;
          }

          if (["PENDING", "APPROVED", "PROCESSING", "IN_PRODUCTION", "DISPATCHED", "DELIVERY_ISSUE"].includes(fo.status)) {
            demandRecords.push({
              recordType: "SUPPLY_ORDER",
              id: fo.id,
              referenceNumber: foNum,
              franchiseId: fo.franchiseId || "",
              franchiseName: fName,
              quantity: qty,
              requiredBy: fo.expectedDispatchDate || fo.requiredBy || undefined,
              status: fo.status,
              createdAt: fo.createdAt || new Date().toISOString(),
            });
          }
        });

        // HQ available balance — Product has no currentStock field at all
        // (it's a catalog/recipe record, not a stock record), so this used
        // to always evaluate to 0 regardless of real stock.
        return {
          productId: prod.id,
          productName: prod.name,
          category: prod.category,
          sku: prod.sku || "",
          unit: matchedItems[0]?.unit || "KG",
          hqInventoryItemId: hqItemId,
          hqAvailableStock: hqAvailable,
          hqMinimumStock,
          hqReservedStock: reservedStockQty,
          inTransitStock: inTransitStockQty,
          totalFranchiseAvailableStock: totalBranchAvailable,
          totalFranchiseDamagedStock: totalBranchDamaged,
          pendingDemandQuantity: pendingDemandQty,
          pendingRequestCount: pendingReqCount,
          approvedDemandQuantity: approvedDemandQty,
          approvedOrderCount: approvedOrderCount,
          branchStockBreakdown: branchStockBreakdown,
          demandRecords: demandRecords,
        };
      });

      // InventoryItem-only rows: packaged/retail SKUs that have real stock
      // but no matching Product catalog entry (see matchesProduct — this is
      // the normal case for a packaging-created variant). Grouped by exact
      // SKU so KG and PCS never mix, and never merged into any Product row.
      const claimedItemIds = new Set(
        inventoryItems.filter((it) => finishedProducts.some((p) => matchesProduct(it, p))).map((it) => it.id)
      );
      const unclaimedItems = inventoryItems.filter((it) => it.sku && !claimedItemIds.has(it.id));
      const bySku = new Map<string, any[]>();
      unclaimedItems.forEach((it) => {
        const sku = it.sku as string;
        bySku.set(sku, [...(bySku.get(sku) || []), it]);
      });
      const inventoryOnlyItems: InventoryDemandItem[] = Array.from(bySku.entries()).map(([sku, group]) => {
        const { hqAvailable, totalBranchAvailable, branchStockBreakdown, hqItemId } = summarizeStock(group, franchises);
        return {
          productId: `inv:${sku}`,
          productName: group[0].name,
          sku,
          unit: group[0].unit || "KG",
          hqInventoryItemId: hqItemId,
          hqAvailableStock: hqAvailable,
          hqReservedStock: 0,
          inTransitStock: 0,
          totalFranchiseAvailableStock: totalBranchAvailable,
          totalFranchiseDamagedStock: 0,
          pendingDemandQuantity: 0,
          pendingRequestCount: 0,
          approvedDemandQuantity: 0,
          approvedOrderCount: 0,
          branchStockBreakdown,
          demandRecords: [],
        };
      });

      setDemandItems([...items, ...inventoryOnlyItems]);
    } catch (e) {
      console.error("Failed to load finished goods demand data:", e);
      toast.error("Failed to sync finished goods demand");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDemandData();
    loadPricing();
  }, [fetchDemandData, loadPricing]);

  // Real-time refresh listeners for instant updates
  useEffect(() => {
    const handleRefresh = () => fetchDemandData();
    window.addEventListener("erp:refresh-product-requests", handleRefresh);
    window.addEventListener("erp:refresh-franchise-orders", handleRefresh);
    window.addEventListener("erp:refresh-inventory", handleRefresh);
    window.addEventListener("focus", handleRefresh);
    return () => {
      window.removeEventListener("erp:refresh-product-requests", handleRefresh);
      window.removeEventListener("erp:refresh-franchise-orders", handleRefresh);
      window.removeEventListener("erp:refresh-inventory", handleRefresh);
      window.removeEventListener("focus", handleRefresh);
    };
  }, [fetchDemandData]);

  // Stock-level rules — shared by the Out of Stock / Low Stock filter tabs
  // AND their summary cards, so a card count always equals its tab's rows.
  const isOutOfStock = (item: InventoryDemandItem) => item.hqAvailableStock <= 0;
  const isLowStock = (item: InventoryDemandItem) =>
    threshold !== null && finishedGoodsStockStatus(item.hqAvailableStock, threshold) === 'LOW_STOCK';

  // Filters
  const filtered = demandItems.filter((item) => {
    const q = searchTerm.trim().toLowerCase();
    const matchSearch =
      !searchTerm ||
      item.productName.toLowerCase().includes(q) ||
      item.sku.toLowerCase().includes(q);

    let matchDemand = true;
    if (demandFilter === "IN_STOCK") {
      matchDemand = threshold !== null && finishedGoodsStockStatus(item.hqAvailableStock, threshold) === 'IN_STOCK';
    } else if (demandFilter === "OUT_OF_STOCK") {
      matchDemand = isOutOfStock(item);
    } else if (demandFilter === "LOW_STOCK") {
      matchDemand = isLowStock(item);
    } else if (demandFilter === "RESERVED") {
      matchDemand = item.hqReservedStock > 0;
    } else if (demandFilter === "IN_TRANSIT") {
      matchDemand = item.inTransitStock > 0;
    } else if (demandFilter === "PENDING_DEMAND") {
      matchDemand = item.pendingDemandQuantity > 0;
    } else if (demandFilter === "APPROVED") {
      matchDemand = item.approvedDemandQuantity > 0;
    }

    return matchSearch && matchDemand;
  });

  const sorted = [...filtered].sort((a, b) =>
    (sortBy === "STOCK_HIGH" ? b.hqAvailableStock - a.hqAvailableStock
      : sortBy === "STOCK_LOW" ? a.hqAvailableStock - b.hqAvailableStock
      : sortBy === "DEMAND" ? b.pendingDemandQuantity - a.pendingDemandQuantity
      : 0) || a.productName.localeCompare(b.productName) || a.sku.localeCompare(b.sku, undefined, { numeric: true }));
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = sorted.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const isFiltered = !!searchTerm.trim() || demandFilter !== "ALL";

  // Products are counted in different units (KG, PC, ...), so totals are kept
  // per unit ("97 KG, 10 PC") and never added together.
  const totalByUnit = (getQty: (item: InventoryDemandItem) => number): string => {
    const map = new Map<string, number>();
    demandItems.forEach((item) => {
      const qty = getQty(item);
      if (!qty) return;
      const unit = (item.unit || "UNIT").toUpperCase();
      map.set(unit, (map.get(unit) || 0) + qty);
    });
    return Array.from(map.entries()).map(([unit, qty]) => `${qty.toLocaleString("en-IN")} ${unit}`).join(", ") || "0";
  };

  // There are no branches yet — Stock Hub stays HQ-focused until a real
  // branch/stock-transfer scenario actually produces branch stock. Keyed off
  // real data (not a franchise count or a manual flag) so this self-reveals
  // the moment a transfer lands, with no further code change needed.
  const hasAnyBranchHoldings = demandItems.some((i) => i.totalFranchiseAvailableStock > 0);
  const columnCount = 5 + (pricingShowCost ? 1 : 0) + (hasAnyBranchHoldings ? 1 : 0);

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-500 w-full min-w-0">
      <FinishedGoodsLowStockNotice />
      <FinishedGoodsSummary
        filter={demandFilter}
        onFilter={setDemandFilter}
        threshold={threshold}
        loading={loading}
        counts={{
          all: demandItems.length,
          inStock: threshold === null ? 0 : demandItems.filter((i) => finishedGoodsStockStatus(i.hqAvailableStock, threshold) === "IN_STOCK").length,
          low: demandItems.filter(isLowStock).length,
          out: demandItems.filter(isOutOfStock).length,
        }}
        hqStock={totalByUnit((i) => i.hqAvailableStock)}
        reserved={totalByUnit((i) => i.hqReservedStock)}
        inTransit={totalByUnit((i) => i.inTransitStock)}
        pending={totalByUnit((i) => i.pendingDemandQuantity)}
        approved={totalByUnit((i) => i.approvedDemandQuantity)}
      />

      {/* ── Search, sort and refresh ── */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full min-w-0">
        <div className="relative flex-1 min-w-0">
          <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            aria-label="Search by Product Name or SKU"
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search product name or SKU"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-10 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-orange-500 dark:border-white/10 dark:bg-card dark:text-slate-100"
          />
          {searchTerm && (
            <button type="button" aria-label="Clear search" onClick={() => setSearchTerm("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
              <X size={16} />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Sort products"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="h-11 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-orange-500 dark:border-white/10 dark:bg-card dark:text-slate-200"
          >
            <option value="STOCK_HIGH">Most stock first</option>
            <option value="STOCK_LOW">Least stock first</option>
            <option value="DEMAND">Most branch orders first</option>
            <option value="NAME">Name A to Z</option>
          </select>
          <input ref={importFileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleImportFileSelect} />
          {importActionTarget ? createPortal(bulkImportButton, importActionTarget) : bulkImportButton}
          <button
            type="button"
            onClick={fetchDemandData}
            aria-label="Refresh"
            title="Refresh"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:text-orange-500 dark:border-white/10 dark:bg-card"
          >
            <RefreshCw size={17} className={clsx(loading && "animate-spin text-orange-500")} />
          </button>
        </div>
      </div>

      {/* ── Product list ── */}
      <div className="bg-white dark:bg-card border border-slate-200 dark:border-white/10 rounded-2xl overflow-hidden w-full min-w-0">
        <div className="overflow-x-auto custom-scrollbar w-full max-w-full">
          <table className="block md:table w-full text-left text-sm">
            <thead className="hidden md:table-header-group bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <tr>
                <th className="px-4 py-3 font-semibold">Product</th>
                <th className="px-3 py-3 font-semibold">HQ stock</th>
                <th className="px-3 py-3 font-semibold">Selling price (without GST)</th>
                {pricingShowCost && <th className="px-3 py-3 font-semibold text-right">Stock value</th>}
                {hasAnyBranchHoldings && <th className="px-3 py-3 font-semibold">Branch stock</th>}
                <th className="px-3 py-3 font-semibold">Branch orders</th>
                <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="block md:table-row-group divide-y divide-slate-100 dark:divide-white/5">
              {visible.length === 0 && (
                <tr className="block md:table-row">
                  <td colSpan={columnCount} className="block md:table-cell px-4 py-16 text-center text-slate-500">
                    {loading ? (
                      <span role="status" className="inline-flex items-center gap-2"><Loader2 size={17} className="animate-spin" /> Loading products...</span>
                    ) : (
                      <>
                        <Package size={36} strokeWidth={1.25} className="mx-auto mb-2 text-slate-300" />
                        <p className="font-medium text-slate-700 dark:text-slate-200">{isFiltered ? "No products match" : "No finished goods yet"}</p>
                        {isFiltered && (
                          <button type="button" onClick={() => { setSearchTerm(""); setDemandFilter("ALL"); }} className="mt-2 text-sm font-semibold text-orange-600 hover:underline">Show all products</button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              )}
              {visible.map((item) => {
                const lotsOpen = expandedLotsId === item.productId;
                const hasLots = !!item.sku && !isUncatalogued(item);
                const quarantined = quarantinedOf(item.sku);
                const price = pricingOf(item.sku);
                return (
                  <React.Fragment key={item.productId}>
                    <tr className={clsx("block py-2 md:table-row md:py-0 hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors", lotsOpen && "bg-orange-50/50 dark:bg-orange-500/5")}>
                      <td className="block md:table-cell px-4 py-2 md:py-3 md:align-middle md:min-w-[150px]">
                        <p className="font-semibold text-slate-900 dark:text-white">{item.productName}</p>
                        {variantLabel(item) && <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">{variantLabel(item)}</p>}
                        <p className="text-xs text-slate-500 dark:text-slate-400">{item.sku || "No SKU"}</p>
                        {isUncatalogued(item) && <p className="mt-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">Cannot be sold yet: add it to Products first</p>}
                      </td>

                      <td className={CELL}>
                        <span className={CELL_LABEL}>HQ stock</span>
                        <div className="text-right md:text-left whitespace-nowrap">
                          <p className="text-base font-bold tabular-nums text-slate-900 dark:text-white">{item.hqAvailableStock.toLocaleString("en-IN")} <span className="text-xs font-normal text-slate-500">{item.unit}</span></p>
                          <FinishedGoodsStockBadge available={item.hqAvailableStock} />
                          {quarantined > 0 && <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400" title="Blocked by a batch recall">{quarantined} {item.unit} blocked, not for sale</p>}
                          {item.hqReservedStock > 0 && <p className="mt-1 text-xs text-slate-500">{item.hqReservedStock} {item.unit} reserved</p>}
                          {item.inTransitStock > 0 && <p className="mt-1 text-xs text-slate-500">{item.inTransitStock} {item.unit} on the way</p>}
                        </div>
                      </td>

                      <td className={CELL}>
                        <span className={CELL_LABEL}>Price</span>
                        {price ? (
                          <Link href="/sales/set-price" title="Change in Set Price" className="group/price grid gap-y-0.5 text-xs md:max-w-[190px]">
                            {SKU_PRICE_FIELDS.filter((t) => t.selling).map((t) => (
                              <span key={t.key} className="flex justify-between gap-3 whitespace-nowrap">
                                <span className="text-slate-500 dark:text-slate-400">{PRICE_LABELS[t.key] || t.label}</span>
                                {price[t.key] != null
                                  ? <span className="font-semibold tabular-nums text-slate-800 dark:text-slate-100 group-hover/price:underline">{formatINR(price[t.key])}</span>
                                  : <span className="font-medium text-amber-700 dark:text-amber-400 group-hover/price:underline">Not set</span>}
                              </span>
                            ))}
                          </Link>
                        ) : <span className="text-slate-400">—</span>}
                      </td>

                      {pricingShowCost && (
                        <td className={clsx(CELL, "md:text-right whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300")}>
                          <span className={CELL_LABEL}>Stock value</span>
                          {price?.stockValue != null ? formatINR(price.stockValue) : "—"}
                        </td>
                      )}

                      {hasAnyBranchHoldings && (
                        <td className={CELL}>
                          <span className={CELL_LABEL}>Branch stock</span>
                          {item.totalFranchiseAvailableStock > 0 ? (
                            <button type="button" onClick={() => setSelectedBranchProduct(item)} title="See which branch has it" className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-sm font-medium text-slate-700 underline-offset-2 hover:underline dark:text-slate-200">
                              <Building2 size={14} className="text-slate-400" /> {item.totalFranchiseAvailableStock} {item.unit}
                            </button>
                          ) : <span className="px-2 text-slate-400">—</span>}
                        </td>
                      )}

                      <td className={CELL}>
                        <span className={CELL_LABEL}>Branch orders</span>
                        {item.pendingDemandQuantity > 0 ? (
                          <button type="button" onClick={() => setSelectedDemandProduct(item)} className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-3 text-sm font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
                            <Send size={14} /> {item.pendingDemandQuantity} {item.unit} waiting
                          </button>
                        ) : item.demandRecords.length > 0 ? (
                          <button type="button" onClick={() => setSelectedDemandProduct(item)} className="min-h-9 whitespace-nowrap rounded-lg px-2 text-sm font-medium text-slate-700 underline-offset-2 hover:underline dark:text-slate-200">
                            View {item.demandRecords.length} {item.demandRecords.length === 1 ? "order" : "orders"}
                          </button>
                        ) : <span className="px-2 text-slate-400">None</span>}
                      </td>

                      <td className="block md:table-cell px-4 py-2 md:py-3.5 md:align-middle">
                        <div className="flex items-center gap-2 md:flex-col md:items-stretch 2xl:flex-row 2xl:items-center 2xl:justify-end">
                          {hasLots && (
                            <button type="button" aria-expanded={lotsOpen} onClick={() => setExpandedLotsId(lotsOpen ? null : item.productId)} className={ROW_BUTTON}>
                              Lots <ChevronRight size={14} className={clsx("transition-transform", lotsOpen && "rotate-90")} />
                            </button>
                          )}
                          {isUncatalogued(item) ? (
                            <button type="button" onClick={() => goToCreateProduct(item)} title="Add this item to Products so it can be sold" className="inline-flex min-h-9 items-center whitespace-nowrap rounded-lg bg-orange-600 px-3 text-sm font-semibold text-white hover:bg-orange-700">
                              Create Product
                            </button>
                          ) : (
                            <button type="button" onClick={() => openEditPage(item)} disabled={!isEditable(item) || creatingItemId === item.productId} className={ROW_BUTTON}>
                              {creatingItemId === item.productId ? <RefreshCw size={14} className="animate-spin" /> : <Edit2 size={14} />} Edit
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {lotsOpen && item.sku && (
                      <tr className="block md:table-row">
                        <td colSpan={columnCount} className="block md:table-cell p-0">
                          <FinishedGoodsLotsPanel sku={item.sku} unit={item.unit} prices={pricingOf(item.sku)} />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {sorted.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-white/10 px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
            <span>Showing {(currentPage - 1) * PAGE_SIZE + 1} to {Math.min(currentPage * PAGE_SIZE, sorted.length)} of {sorted.length}</span>
            {pageCount > 1 && (
              <span className="flex items-center gap-2">
                <button type="button" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 1} className={ROW_BUTTON}>Previous</button>
                <span className="tabular-nums">{currentPage} / {pageCount}</span>
                <button type="button" onClick={() => setPage(currentPage + 1)} disabled={currentPage === pageCount} className={ROW_BUTTON}>Next</button>
              </span>
            )}
          </div>
        )}
      </div>

      {/* ── Demand Drawer Modal ── */}
      <ProductDemandDrawer
        item={selectedDemandProduct}
        onClose={() => setSelectedDemandProduct(null)}
      />

      {/* ── Branch Stock Holdings Drawer Modal ── */}
      <BranchStockDrawer
        item={selectedBranchProduct}
        onClose={() => setSelectedBranchProduct(null)}
      />

      {/* ── Bulk Import from Excel ── */}
      <Modal
        isOpen={showImportModal && !isImportMinimized}
        onClose={() => { setShowImportModal(false); setIsImportMinimized(false); setImportRows([]); setImportResult(null); setImportDuplicates([]); setImportInvalid([]); }}
        onMinimize={() => setIsImportMinimized(true)}
        title="IMPORT FINISHED GOODS FROM EXCEL"
        size="xl"
        footer={
          importing ? (
            <div className="flex items-center justify-between w-full text-xs font-bold text-slate-500 px-2">
              <span className="flex items-center gap-2 text-[#f58220]">
                <Loader2 size={15} className="animate-spin" />
                Importing {importProgress.current} of {importProgress.total} items... ({importProgress.percent}%)
              </span>
              <button
                type="button"
                disabled
                className="px-7 py-3 bg-[#e2e8f0] dark:bg-slate-800 text-[#94a3b8] dark:text-slate-500 rounded-xl text-xs font-bold cursor-not-allowed"
              >
                Importing...
              </button>
            </div>
          ) : importResult ? (
            <button
              type="button"
              onClick={() => { setShowImportModal(false); setIsImportMinimized(false); setImportRows([]); setImportResult(null); setImportDuplicates([]); setImportInvalid([]); }}
              className="px-6 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-black transition-colors"
            >
              Done
            </button>
          ) : (
            <div className="flex items-center justify-end gap-3 w-full">
              <button
                type="button"
                onClick={() => { setShowImportModal(false); setIsImportMinimized(false); setImportRows([]); }}
                className="px-6 py-2.5 text-sm font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={importing || importRows.filter(r => !r.error).length === 0}
                className={clsx(
                  "px-8 py-3 text-sm font-bold rounded-xl transition-all shadow-2xs cursor-pointer",
                  importRows.filter(r => !r.error).length > 0 && !importing
                    ? "bg-[#f58220] hover:bg-[#e8740e] text-white hover:shadow-md"
                    : "bg-[#e2e8f0] dark:bg-slate-800 text-[#94a3b8] dark:text-slate-500 cursor-not-allowed"
                )}
              >
                {`Import ${importRows.filter(r => !r.error).length} Items`}
              </button>
            </div>
          )
        }
      >
        {importing ? (
          <div className="py-12 px-6 flex flex-col items-center justify-center text-center space-y-6 animate-in fade-in zoom-in-95 duration-300">
            {/* Animated Ring Spinner & Icon */}
            <div className="relative flex items-center justify-center w-24 h-24">
              <div className="absolute inset-0 rounded-full border-4 border-orange-100 dark:border-orange-950/40" />
              <div className="absolute inset-0 rounded-full border-4 border-[#f58220] border-t-transparent animate-spin" />
              <div className="w-16 h-16 rounded-full bg-orange-500/10 text-[#f58220] flex items-center justify-center shadow-inner">
                <UploadCloud size={30} className="animate-bounce" />
              </div>
            </div>

            <div className="space-y-1.5 max-w-md">
              <h3 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-tight">
                Importing Finished Goods...
              </h3>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Please wait while we validate and process your catalog items into the database.
              </p>
            </div>

            {/* Real-time Progress Bar & Counters */}
            <div className="w-full max-w-lg space-y-3 bg-slate-50 dark:bg-slate-900/60 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-slate-700 dark:text-slate-300 flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin text-[#f58220]" />
                  <span>{importProgress.current} of {importProgress.total} items imported</span>
                </span>
                <span className="text-[#f58220] font-black text-sm font-mono">
                  {importProgress.percent}%
                </span>
              </div>

              {/* Progress Track & Fill Bar */}
              <div className="w-full h-3.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden p-0.5 relative">
                <div
                  className="h-full bg-gradient-to-r from-[#f58220] to-[#ff9838] rounded-full transition-all duration-300 ease-out shadow-sm relative overflow-hidden"
                  style={{ width: `${importProgress.percent}%` }}
                >
                  <div className="absolute inset-0 bg-white/20 animate-pulse" />
                </div>
              </div>

              <div className="flex justify-between items-center text-[11px] text-slate-400 font-medium pt-0.5">
                <span>Processing batch records...</span>
                <span>Total: {importProgress.total} items</span>
              </div>
            </div>
          </div>
        ) : importResult ? (
          <div className="py-6 space-y-4">
            <div className="text-center space-y-3">
              <div className="w-16 h-16 mx-auto rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600">
                <CheckCircle2 size={32} />
              </div>
              <p className="text-lg font-bold text-slate-800 dark:text-white">
                {importResult.success + importResult.updated + importResult.duplicates + importResult.invalid} rows processed
              </p>
              <div className="flex items-center justify-center gap-4 text-sm font-semibold">
                <span className="text-emerald-600">{importResult.success} New</span>
                {importResult.updated > 0 && <span className="text-blue-600">{importResult.updated} Prices updated</span>}
                {importResult.duplicates > 0 && <span className="text-amber-600">{importResult.duplicates} No change</span>}
                {importResult.invalid > 0 && <span className="text-rose-600">{importResult.invalid} Not saved</span>}
              </div>
            </div>

            {importDuplicates.length > 0 && (
              <div>
                <p className="text-xs font-bold text-amber-600 uppercase tracking-wider mb-1.5">No change (already up to date)</p>
                <div className="border border-amber-100 rounded-xl overflow-hidden max-h-[25vh] overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-amber-50 sticky top-0">
                      <tr>
                        <th className="px-3 py-2 text-left font-bold text-amber-700">Name</th>
                        <th className="px-3 py-2 text-left font-bold text-amber-700">SKU</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importDuplicates.map((f, i) => (
                        <tr key={i} className="border-t border-amber-50">
                          <td className="px-3 py-2 font-semibold text-slate-800">{f.name}</td>
                          <td className="px-3 py-2 text-slate-600 font-mono">{f.sku}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {importInvalid.length > 0 && (
              <div>
                <p className="text-xs font-bold text-rose-600 uppercase tracking-wider mb-1.5">Not saved</p>
                <div className="border border-rose-100 rounded-xl overflow-hidden max-h-[25vh] overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-rose-50 sticky top-0">
                      <tr>
                        <th className="px-3 py-2 text-left font-bold text-rose-600">Name</th>
                        <th className="px-3 py-2 text-left font-bold text-rose-600">Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importInvalid.map((f, i) => (
                        <tr key={i} className="border-t border-rose-50">
                          <td className="px-3 py-2 font-semibold text-slate-800">{f.name}</td>
                          <td className="px-3 py-2 text-rose-600">{f.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-1">
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                {importRows.length > 0 ? (
                  <>{importRows.length} rows found · {importRows.filter(r => r.error).length} with errors will be skipped.</>
                ) : (
                  <>Select an Excel file (.xlsx, .csv) to preview finished goods before importing.</>
                )}
              </p>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="flex items-center gap-1.5 text-sm font-bold text-[#f58220] hover:underline cursor-pointer"
              >
                <Download size={15} /> Download Template
              </button>
            </div>

            {importRows.length > 0 && (
              <label className="flex items-start gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={importInclGst} onChange={(e) => setImportInclGst(e.target.checked)} className="mt-0.5 accent-[#f58220]" />
                <span>
                  Franchise and dealer prices in this file already include GST.
                  <span className="block text-slate-400">Leave it off if GST is added on top. MRP always includes GST.</span>
                </span>
              </label>
            )}

            {importRows.length === 0 ? (
              <div
                onClick={() => importFileRef.current?.click()}
                className="border-2 border-dashed border-slate-200 dark:border-slate-800 hover:border-[#f58220] rounded-2xl p-10 text-center bg-slate-50/50 dark:bg-slate-900/50 hover:bg-orange-50/20 transition-all cursor-pointer group"
              >
                <UploadCloud size={44} className="mx-auto text-slate-400 group-hover:text-[#f58220] transition-colors mb-3" />
                <p className="text-base font-bold text-slate-800 dark:text-slate-200 mb-1">Click to select or drag & drop an Excel file</p>
                <p className="text-xs text-slate-400 mb-4">Supported formats: .xlsx, .xls, .csv</p>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); importFileRef.current?.click(); }}
                  className="px-5 py-2.5 bg-[#f58220] hover:bg-[#e8740e] text-white text-xs font-bold rounded-xl shadow-2xs transition-all"
                >
                  Browse File
                </button>
              </div>
            ) : (
              <div className="border border-slate-200/80 dark:border-slate-800 rounded-2xl max-h-[50vh] overflow-auto shadow-2xs">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900/90 sticky top-0 z-10 border-b border-slate-200/60 dark:border-slate-800">
                    <tr>
                      <th className="py-3 px-4 text-left font-bold text-slate-500">Category</th>
                      <th className="py-3 px-3 text-left font-bold text-slate-500">Name</th>
                      <th className="py-3 px-3 text-left font-bold text-slate-500">Size</th>
                      <th className="py-3 px-3 text-left font-bold text-slate-500">Unit</th>
                      <th className="py-3 px-3 text-left font-bold text-slate-500">GST %</th>
                      {IMPORT_PRICE_COLUMNS.map((c) => (
                        <th key={c.key} className="py-3 px-3 text-right font-bold text-slate-500">{c.label}</th>
                      ))}
                      <th className="py-3 px-3 text-left font-bold text-slate-500">Auto SKU</th>
                      <th className="py-3 px-4 text-left font-bold text-slate-500">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 bg-white dark:bg-slate-950">
                    {importRows.map((row, i) => (
                      <tr key={i} className={clsx(row.error && "bg-rose-50/40 dark:bg-rose-950/20")}>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{row.category || "—"}</td>
                        <td className="py-3 px-3 font-semibold text-slate-800 dark:text-slate-200">{row.name || "—"}</td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-400">{row.size || "—"}</td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-400">{row.unit || "—"}</td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-400">{row.gstPercent ? `${row.gstPercent}%` : "5 (new items)"}</td>
                        {IMPORT_PRICE_COLUMNS.map((c) => (
                          <td key={c.key} className="py-3 px-3 text-right text-slate-700 dark:text-slate-300 font-medium whitespace-nowrap">
                            {row[c.key] ? `₹${row[c.key]}` : "—"}
                          </td>
                        ))}
                        <td className="py-3 px-3 text-slate-500 font-mono">{importSkus[i] || "—"}</td>
                        <td className="py-3 px-4">
                          {row.error ? (
                            <span className="text-rose-500 dark:text-rose-400 font-bold">{row.error}</span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">Ready</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ── Minimized Floating Import Widget ── */}
      {
        showImportModal && isImportMinimized && (
          <MinimizedImportWidget
            title="Import Finished Goods"
            importing={importing}
            importProgress={importProgress}
            importResult={importResult}
            importRowsCount={importRows.length}
            onRestore={() => setIsImportMinimized(false)}
            onClose={() => {
              setShowImportModal(false);
              setIsImportMinimized(false);
              setImportRows([]);
              setImportResult(null);
              setImportDuplicates([]);
              setImportInvalid([]);
            }}
          />
        )
      }
    </div >
  );
}
