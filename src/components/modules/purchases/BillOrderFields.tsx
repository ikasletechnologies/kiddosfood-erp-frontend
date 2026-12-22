"use client";

import { useEffect, useState } from "react";
import { inventoryApi, productsApi, rawMaterialsApi } from "@/lib/api";
import { usePurchaseBranch } from "@/components/branch/BranchScope";
import { PAYMENT_TERMS_OPTIONS, isAdvanceTerms, paymentTermsLabel } from "@/lib/po-payment-terms";
import { purchaseBusinessDate } from "@/lib/purchase-dates";
import { dedupeBy, matchesSearch } from "@/lib/search";
import AnchoredDropdown from "@/components/ui/AnchoredDropdown";

/** The Purchase Order form's own fields, on a purchase bill. */
export interface BillOrderDetails {
  purchaseType: string;
  isBulk: boolean;
  /** Empty: the same day as the bill. */
  poDate: string;
  expectedDeliveryDate: string;
  paymentTerms: string;
  warehouseId: string;
}

export const EMPTY_ORDER_DETAILS: BillOrderDetails = {
  purchaseType: "RAW_MATERIAL", isBulk: false, poDate: "", expectedDeliveryDate: "", paymentTerms: "IMMEDIATE", warehouseId: "",
};

const dayOf = (value?: string | null) => (value ? purchaseBusinessDate(new Date(value)) : "");

/** The same details of the order a bill was made from. */
export const orderDetailsOf = (po: any): BillOrderDetails => ({
  purchaseType: po?.purchaseType === "FINISHED_GOOD" ? "FINISHED_GOODS" : po?.purchaseType || "RAW_MATERIAL",
  isBulk: false,
  poDate: dayOf(po?.createdAt),
  expectedDeliveryDate: dayOf(po?.expectedDeliveryDate),
  paymentTerms: po?.paymentTerms || "IMMEDIATE",
  warehouseId: po?.warehouseId || "",
});

const PURCHASE_TYPES = [
  ["ALL", "All"], ["RAW_MATERIAL", "Raw Material"], ["FINISHED_GOODS", "Finished Goods"], ["PACKAGING", "Packaging"],
  ["EQUIPMENT", "Equipment"], ["CONSUMABLES", "Consumables"], ["SERVICES", "Services"], ["OTHERS", "Others"],
];

const labelCls = "block text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5";
const inputCls = "w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white outline-none focus:border-orange-400 bg-white dark:bg-[#13151f] transition-colors disabled:opacity-70 disabled:cursor-not-allowed";

export function BillOrderFields({ value, onChange, billDate, locked }: {
  value: BillOrderDetails; onChange: (patch: Partial<BillOrderDetails>) => void; billDate: string; locked: boolean;
}) {
  const branchId = usePurchaseBranch();
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    inventoryApi.getWarehouses().then((res: any) => setWarehouses(Array.isArray(res.data) ? res.data : [])).catch(() => {});
  }, []);
  // Paying is done with Make Payment on the saved bill, so the terms that pay
  // an advance while ordering are only shown when the order already has them.
  const terms = PAYMENT_TERMS_OPTIONS.filter(o => !isAdvanceTerms(o.value));

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 border-t border-gray-100 dark:border-white/5 mt-5 pt-4">
      <div>
        <label htmlFor="bill-purchase-type" className={labelCls}>Purchase Type</label>
        <select id="bill-purchase-type" className={inputCls} disabled={locked} value={value.purchaseType}
          onChange={e => onChange({ purchaseType: e.target.value, isBulk: false })}>
          {PURCHASE_TYPES.filter(([type]) => !branchId || locked || type !== "FINISHED_GOODS").map(([type, label]) => <option key={type} value={type}>{label}</option>)}
        </select>
        {!locked && value.purchaseType === "FINISHED_GOODS" && (
          <label className="mt-2 flex items-center gap-2 text-xs text-gray-600 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" className="accent-orange-500" checked={value.isBulk} onChange={e => onChange({ isBulk: e.target.checked })} />
            Purchase in Bulk (Unpacked)
          </label>
        )}
      </div>
      <div>
        <label htmlFor="bill-po-date" className={labelCls}>PO Date</label>
        <input id="bill-po-date" type="date" className={inputCls} disabled={locked} max={purchaseBusinessDate()}
          value={value.poDate || billDate} onChange={e => onChange({ poDate: e.target.value })} />
      </div>
      <div>
        <label htmlFor="bill-expected-delivery" className={labelCls}>Expected Delivery</label>
        <input id="bill-expected-delivery" type="date" className={inputCls} disabled={locked}
          value={value.expectedDeliveryDate} onChange={e => onChange({ expectedDeliveryDate: e.target.value })} />
      </div>
      <div>
        <label htmlFor="bill-payment-terms" className={labelCls}>Payment Terms</label>
        <select id="bill-payment-terms" className={inputCls} disabled={locked} value={value.paymentTerms} onChange={e => onChange({ paymentTerms: e.target.value })}>
          {!terms.some(o => o.value === value.paymentTerms) && <option value={value.paymentTerms}>{paymentTermsLabel(value.paymentTerms)}</option>}
          {terms.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="bill-warehouse" className={labelCls}>Delivery Warehouse</label>
        <select id="bill-warehouse" className={inputCls} disabled={locked} value={value.warehouseId} onChange={e => onChange({ warehouseId: e.target.value })}>
          <option value="">Select warehouse</option>
          {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </div>
    </div>
  );
}

/** The items that can be bought under a purchase type: the same lists as the Purchase Order form. */
export function usePurchaseItems(purchaseType: string, isBulk: boolean, enabled: boolean): any[] {
  const branchId = usePurchaseBranch();
  const [list, setList] = useState<any[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let current = true; // an older, slower answer must not replace a newer one
    setList([]);
    const finished = purchaseType === "FINISHED_GOODS";
    const request = finished && isBulk ? productsApi.getBulkNames()
      : finished || purchaseType === "RAW_MATERIAL" ? rawMaterialsApi.getAll(false, undefined, undefined, finished ? "FINISHED_GOOD" : "RAW_MATERIAL")
      : rawMaterialsApi.getAll(false, undefined, purchaseType === "ALL" && !branchId ? undefined : "FINISHED_GOOD");
    request.then((res: any) => {
      if (current) setList(dedupeBy(Array.isArray(res.data) ? res.data : [], (m: any) => m?.inventoryItemId || m?.id));
    }).catch(() => {});
    return () => { current = false; };
  }, [purchaseType, isBulk, branchId, enabled]);
  return list;
}

const SHOWN = 50;

/** Item name of a bill line: pick from the item list, or type a name that is not in it. */
export function BillItemName({ value, options, disabled, onType, onPick }: {
  value: string; options: any[]; disabled: boolean; onType: (name: string) => void; onPick: (item: any) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLInputElement | null>(null);
  const [searching, setSearching] = useState(false); // a picked name opens the whole list again
  const found = options.filter(m => !searching || matchesSearch(value, m.name, m.sku, m.hsnCode)).slice(0, SHOWN);
  return (
    <>
      <input
        aria-label="Item name"
        autoComplete="off"
        className="w-full text-sm text-gray-700 dark:text-white outline-none bg-transparent placeholder-gray-400 dark:placeholder-slate-500 disabled:cursor-not-allowed disabled:opacity-70"
        placeholder="Search or enter item name..."
        value={value}
        disabled={disabled}
        onFocus={e => { setSearching(false); setAnchor(e.currentTarget); }}
        onChange={e => { setSearching(true); setAnchor(e.currentTarget); onType(e.target.value); }}
      />
      {anchor && !disabled && found.length > 0 && (
        <AnchoredDropdown anchor={anchor} onClose={() => setAnchor(null)} minWidth={340} maxWidth={520} maxHeight={280} className="overflow-y-auto py-1">
          {found.map(m => (
            <button key={m.inventoryItemId || m.id} type="button" onClick={() => { onPick(m); setAnchor(null); }}
              className="w-full text-left px-3 py-2 hover:bg-orange-50 dark:hover:bg-white/5">
              <span className="block text-sm font-medium text-gray-800 dark:text-white">{m.name}</span>
              <span className="block text-[11px] text-gray-400 dark:text-slate-500">{[m.sku, `HSN: ${m.hsnCode || "N/A"}`, m.unit].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
        </AnchoredDropdown>
      )}
    </>
  );
}
