"use client";
import { purchaseBusinessDate, purchaseFormDateError } from "@/lib/purchase-dates";

import React, { createContext, useContext, useState, useMemo, useEffect, useRef, useCallback } from "react";
import { roundMoney } from "@/lib/utils";
import { poLineErrors } from "@/lib/po-lines";
import { advancePlanErrors, computePaymentPlan, DEFAULT_ADVANCE_PLAN, PAYMENT_TERMS_REQUIRED, type AdvancePlan } from "@/lib/po-payment-terms";

export interface LineItem {
  id: string;
  materialId: string;
  name: string;
  quantity: number;
  unit: string;
  price: number;
  gstRate: number;
  isBulk?: boolean;
  productId?: string;
}

export interface Vendor {
  [x: string]: any;
  id: string;
  name: string;
  status?: string;
  phone?: string;
  advanceBalance: number;
  balanceDue: number;
  suppliedMaterials?: { materialId: string; name?: string; price: number }[];
}

interface PurchaseOrderContextType {
  selectedVendor: Vendor | null;
  setSelectedVendor: React.Dispatch<React.SetStateAction<Vendor | null>>;
  items: LineItem[];
  addItem: () => void;
  removeItem: (id: string) => void;
  updateItem: (id: string, updates: Partial<LineItem>) => void;
  useAdvance: boolean;
  setUseAdvance: (use: boolean) => void;
  notes: string;
  setNotes: (notes: string) => void;
  totals: {
    [x: string]: any;
    subtotal: number;
    totalGst: number;
    total: number;
    appliedAdvance: number;
    balanceDue: number;
  };
  isValid: boolean;
  errors: string[];
  isSubmitting: boolean;
  setIsSubmitting: (submitting: boolean) => void;
  poNumber: string;
  setPoNumber: (num: string) => void;
  invoiceNo: string;
  setInvoiceNo: (num: string) => void;
  quotationNo: string;
  setQuotationNo: (num: string) => void;
  purchaseDate: string;
  setPurchaseDate: (date: string) => void;
  dueDate: string;
  setDueDate: (date: string) => void;
  originalExpectedDeliveryDate: string;
  expectedDeliveryDate: string;
  setExpectedDeliveryDate: (date: string) => void;
  warehouseId: string;
  setWarehouseId: (id: string) => void;
  purchaseType: string;
  setPurchaseType: (type: string) => void;
  isBulkPurchase: boolean;
  setIsBulkPurchase: (isBulk: boolean) => void;
  paymentTerms: string;
  setPaymentTerms: (terms: string) => void;
  // Advance paid to the vendor at PO creation (Advance Payment terms).
  advancePlan: AdvancePlan;
  updateAdvancePlan: (patch: Partial<AdvancePlan>) => void;
  poStatus: string;
  setPoStatus: (status: string) => void;
  discountAmount: number;
  setDiscountAmount: (amount: number) => void;
  freightCost: number;
  setFreightCost: (amount: number) => void;
  internalNotes: string;
  setInternalNotes: (notes: string) => void;
  vendorNotes: string;
  setVendorNotes: (notes: string) => void;
  getVendorPrice: (materialId: string) => number | null;
  autoFilledIds: Set<string>;
  setAutoFilledIds: (ids: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  editId?: string;
  contextMessage: string | null;
  setContextMessage: (msg: string | null) => void;
}

const PurchaseOrderContext = createContext<PurchaseOrderContextType | undefined>(undefined);

export function PurchaseOrderProvider({ children, editId }: { children: React.ReactNode, editId?: string }) {
  const [selectedVendor, setSelectedVendor] = useState<Vendor | null>(null);
  const [items, setItems] = useState<LineItem[]>([
    { id: "1", materialId: "", name: "", quantity: 0, unit: "KG", price: 0, gstRate: 0 }
  ]);
  const [contextMessage, setContextMessage] = useState<string | null>(null);
  const [autoFilledIds, setAutoFilledIds] = useState<Set<string>>(new Set());
  const [isLoaded, setIsLoaded] = useState(false);
  const prevVendorIdRef = useRef<string | null | undefined>(undefined);
  // Snapshots read (not depended on) by the vendor-change effect below, so it
  // can tell whether the operator has already typed real line items into the
  // table without re-running itself every time items/autoFilledIds change.
  const itemsRef = useRef(items);
  const autoFilledIdsRef = useRef(autoFilledIds);
  useEffect(() => { itemsRef.current = items; }, [items]);
  useEffect(() => { autoFilledIdsRef.current = autoFilledIds; }, [autoFilledIds]);
  const [useAdvance, setUseAdvance] = useState(false);
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [poNumber, setPoNumber] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [quotationNo, setQuotationNo] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(() => purchaseBusinessDate());
  const [dueDate, setDueDate] = useState("");
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState("");
  const [originalExpectedDeliveryDate, setOriginalExpectedDeliveryDate] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [purchaseType, setPurchaseType] = useState("RAW_MATERIAL");
  const [isBulkPurchase, setIsBulkPurchase] = useState(false);
  const [paymentTerms, setPaymentTerms] = useState("");
  const [advancePlan, setAdvancePlan] = useState<AdvancePlan>(DEFAULT_ADVANCE_PLAN);
  const updateAdvancePlan = useCallback((patch: Partial<AdvancePlan>) => setAdvancePlan(prev => ({ ...prev, ...patch })), []);
  const [poStatus, setPoStatus] = useState("DRAFT");
  // Money already paid on the PO being edited (0 for a new PO).
  const [alreadyPaid, setAlreadyPaid] = useState(0);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [freightCost, setFreightCost] = useState(0);
  const [internalNotes, setInternalNotes] = useState("");
  const [vendorNotes, setVendorNotes] = useState("");

  // Load draft from localStorage or fetch existing PO on mount
  useEffect(() => {
    if (editId) {
      // Fetch existing PO
      import('@/lib/api').then(({ purchaseOrdersApi }) => {
        purchaseOrdersApi.getById(editId).then((res) => {
          const po = res.data;
          if (po.poNumber) setPoNumber(po.poNumber);
          else if (po.id) setPoNumber(`PO-${po.id.slice(0, 8)}`);
          if (po.vendor) {
            setSelectedVendor(po.vendor);
            prevVendorIdRef.current = po.vendor.id;
          } else {
            prevVendorIdRef.current = null;
          }
          if (po.poItems && po.poItems.length > 0) {
            setItems(po.poItems.map((item: any) => ({
              id: item.id || Math.random().toString(36).substr(2, 9),
              materialId: item.inventoryItemId,
              name: item.inventoryItem?.name || "",
              quantity: item.quantity,
              unit: item.inventoryItem?.unit || "KG",
              price: item.price,
              // `??` — a saved 0% line must reopen as 0%, not the 5% default.
              gstRate: item.gstRate ?? 0
            })));
          }
          if (po.purchaseType) setPurchaseType(po.purchaseType);
          if (po.createdAt) setPurchaseDate(purchaseBusinessDate(new Date(po.createdAt)));
          if (po.status) setPoStatus(po.status);
          if (po.warehouseId) {
            setWarehouseId(po.warehouseId);
          } else if (po.franchise?.primaryWarehouseId) {
            setWarehouseId(po.franchise.primaryWarehouseId);
          }
          if (po.expectedDeliveryDate) { const day = purchaseBusinessDate(new Date(po.expectedDeliveryDate)); setExpectedDeliveryDate(day); setOriginalExpectedDeliveryDate(day); }
          if (po.paymentTerms) setPaymentTerms(po.paymentTerms);
          setAlreadyPaid(Number(po.paid) || 0);
          if (po.internalNotes) setInternalNotes(po.internalNotes);
          else if (po.notes) setInternalNotes(po.notes);
          if (po.vendorNotes) setVendorNotes(po.vendorNotes);
          else if (po.deliveryInstructions) setVendorNotes(po.deliveryInstructions);
          if (po.discountAmount !== undefined) setDiscountAmount(Number(po.discountAmount) || 0);
          if (po.freightCost !== undefined) setFreightCost(Number(po.freightCost) || 0);
          if (po.status) setPoStatus(po.status);
          setIsLoaded(true);
        }).catch(err => {
          console.error("Failed to load PO for edit", err);
          setIsLoaded(true);
        });
      });
    } else {
      const prefilled = sessionStorage.getItem('prefilledPoItems');
      if (prefilled) {
        try {
          const parsed = JSON.parse(prefilled);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const mapped = parsed.map((item: any, idx: number) => ({
              id: (idx + 1).toString(),
              materialId: item.materialId,
              name: item.name,
              quantity: item.shortage,
              unit: item.unit || "KG",
              price: 0,
              gstRate: 0
            }));
            setItems(mapped);
            // Production Planning sends the warehouse the shortage is for.
            const prefillWarehouse = parsed.find((i: any) => i.warehouseId)?.warehouseId;
            if (prefillWarehouse) setWarehouseId(prefillWarehouse);
            const rounded = parsed.some((i: any) => i.canonicalShortage !== undefined);
            setContextMessage(`Purchase Order started from Recipe. ${parsed.length} ingredients require restocking.${rounded ? " Weights are rounded up to the next whole gram so the order never falls short." : ""}`);
            setTimeout(() => sessionStorage.removeItem('prefilledPoItems'), 100);
          }
        } catch (e) {
          console.error("Failed to parse prefilled PO items", e);
        }
      }
      // No automatic draft restore: a new PO always opens empty. Unsaved
      // edits live in React state only and are discarded on refresh, back or
      // cancel. A draft exists only when the user clicks "Save As Draft"
      // (a real DRAFT PO on the server).

      // Check if vendorId is in URL (e.g. redirected after creating vendor)
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const vendorIdParam = params.get("vendorId");
        if (vendorIdParam) {
          import('@/lib/api').then(({ vendorsApi }) => {
            vendorsApi.getAll().then((res) => {
              const list = res.data?.vendors || res.data || [];
              const found = list.find((v: any) => v.id === vendorIdParam);
              if (found) {
                const mappedVendor = {
                  id: found.id,
                  name: found.name,
                  phone: found.phone || found.mobile || found.contact,
                  email: found.email,
                  gstNumber: found.gstNumber,
                  advanceBalance: found.advanceBalance || (found.balance < 0 ? Math.abs(found.balance) : 0),
                  balanceDue: found.balanceDue || (found.balance > 0 ? found.balance : 0),
                  creditLimit: found.creditLimit || 0,
                  vendorCode: found.vendorCode,
                  suppliedMaterials: found.suppliedMaterials?.map((sm: any) => ({
                    materialId: sm.materialId,
                    price: sm.price,
                    name: sm.material?.name || "Material"
                  })) || []
                };
                setSelectedVendor(mappedVendor);
                prevVendorIdRef.current = found.id;
              }
            }).catch(err => console.error("Failed to auto-select vendor from URL", err));
          });
        } else {
          prevVendorIdRef.current = null;
        }
      } else {
        prevVendorIdRef.current = null;
      }

      setIsLoaded(true);
    }
  }, [editId]);

  // When vendor changes, automatically synchronize materials under that vendor in the items table
  useEffect(() => {
    if (!isLoaded) return;

    const currentVendorId = selectedVendor?.id || null;
    if (prevVendorIdRef.current !== undefined && prevVendorIdRef.current === currentVendorId) {
      return;
    }
    prevVendorIdRef.current = currentVendorId;

    // Never clobber line items the operator actually chose/edited themselves.
    // A row only counts as "safe to replace" if it's still blank or if it was
    // populated by this same auto-fill (never touched since) — anything else
    // means the operator picked or edited it manually (or it arrived
    // pre-filled from a recipe shortage) and it must survive a vendor
    // change/selection.
    const currentItems = itemsRef.current;
    const hasManualItems = currentItems.some(
      item => item.materialId && !autoFilledIdsRef.current.has(item.id)
    );
    if (hasManualItems) {
      // The rows themselves stay untouched, but a vendor's negotiated rate
      // for a material already on the order is still worth applying — this
      // is what lets a shortage-prefilled PO (materials already chosen, no
      // vendor yet) actually pick up real pricing the moment a vendor is
      // selected, instead of selecting a vendor visibly doing nothing.
      const rateByMaterial = new Map(
        (selectedVendor?.suppliedMaterials || []).map(sm => [sm.materialId, sm.price])
      );
      let changed = false;
      const updated = currentItems.map(item => {
        const rate = item.materialId ? rateByMaterial.get(item.materialId) : undefined;
        if (rate !== undefined && rate !== item.price) {
          changed = true;
          return { ...item, price: rate };
        }
        return item;
      });
      if (changed) {
        setItems(updated);
        setAutoFilledIds(prev => {
          const next = new Set(prev);
          updated.forEach(item => {
            if (item.materialId && rateByMaterial.has(item.materialId)) next.add(item.id);
          });
          return next;
        });
      }
      return;
    }

    if (selectedVendor) {
      if (selectedVendor.suppliedMaterials && selectedVendor.suppliedMaterials.length > 0) {
        // Deduplicate materials by materialId to prevent repeated rows
        const uniqueMaterials: { materialId: string; name?: string; price: number }[] = [];
        const seen = new Set<string>();
        for (const sm of selectedVendor.suppliedMaterials) {
          if (!seen.has(sm.materialId)) {
            seen.add(sm.materialId);
            uniqueMaterials.push(sm);
          }
        }

        const newItems = uniqueMaterials.map((sm, index) => ({
          id: (index + 1).toString(),
          materialId: sm.materialId,
          name: sm.name || "Material",
          quantity: 0,
          unit: "KG",
          price: sm.price || 0,
          gstRate: 0
        }));
        setItems(newItems);
        setAutoFilledIds(new Set(newItems.map(i => i.id)));
      } else {
        // Vendor has no linked materials: reset to one blank line item
        setItems([{ id: "1", materialId: "", name: "", quantity: 0, unit: "KG", price: 0, gstRate: 0 }]);
        setAutoFilledIds(new Set());
      }
    } else {
      // Vendor was unselected/cleared: reset to one blank line item
      setItems([{ id: "1", materialId: "", name: "", quantity: 0, unit: "KG", price: 0, gstRate: 0 }]);
      setAutoFilledIds(new Set());
    }
  }, [selectedVendor, isLoaded]);

  // Initialize defaults only when a restored draft/edit has not supplied dates.
  useEffect(() => {
    const today = new Date();
    if (!editId) setPurchaseDate(purchaseBusinessDate(today));

    const due = new Date();
    due.setDate(due.getDate() + 15);
    setDueDate((current) => current || due.toISOString().split('T')[0]);
  }, [editId]);

  useEffect(() => {
    if (editId) return;
    const refresh = () => setPurchaseDate(purchaseBusinessDate());
    refresh(); const timer = window.setInterval(refresh, 60000); window.addEventListener('focus',refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus',refresh); };
  },[editId]);

  const addItem = () => {
    setItems(prev => [
      ...prev,
      { id: Math.random().toString(36).substr(2, 9), materialId: "", name: "", quantity: 0, unit: "KG", price: 0, gstRate: 0 }
    ]);
  };

  const removeItem = (id: string) => {
    if (items.length > 1) {
      setItems(prev => prev.filter(item => item.id !== id));
    } else {
      // Reset the single item instead of removing
      setItems([{ id: "1", materialId: "", name: "", quantity: 0, unit: "KG", price: 0, gstRate: 0 }]);
    }
  };

  const updateItem = (id: string, updates: Partial<LineItem>) => {
    setItems(prev => prev.map(item => item.id === id ? { ...item, ...updates } : item));
  };

  // Returns the vendor-linked price for a material, or null if not found
  const getVendorPrice = (materialId: string): number | null => {
    if (!selectedVendor?.suppliedMaterials) return null;
    const linked = selectedVendor.suppliedMaterials.find(sm => sm.materialId === materialId);
    return linked ? linked.price : null;
  };

  const totals = useMemo(() => {
    const rawSubtotal = items.reduce((acc, item) => {
      const q = Number(item.quantity) || 0;
      const p = Number(item.price) || 0;
      return acc + roundMoney(q * p);
    }, 0);
    const subtotal = roundMoney(rawSubtotal);

    const parsedDiscount = Number(discountAmount);
    const validDiscount = (Number.isFinite(parsedDiscount) && parsedDiscount >= 0) 
      ? roundMoney(Math.min(parsedDiscount, subtotal)) 
      : 0;

    const parsedFreight = Number(freightCost);
    const validFreight = (Number.isFinite(parsedFreight) && parsedFreight >= 0)
      ? roundMoney(parsedFreight)
      : 0;

    const taxableAfterDiscount = roundMoney(Math.max(0, subtotal - validDiscount));
    const ratio = subtotal > 0 ? taxableAfterDiscount / subtotal : 1;

    const baseGst = items.reduce((acc, item) => {
      const q = Number(item.quantity) || 0;
      const p = Number(item.price) || 0;
      const g = Number(item.gstRate) || 0;
      const lineGross = roundMoney(q * p);
      return acc + roundMoney(lineGross * (g / 100));
    }, 0);
    const totalGst = roundMoney(validDiscount > 0 ? baseGst * ratio : baseGst);
    
    // CGST/SGST vs IGST split
    const vendorState = (selectedVendor?.state || "").toLowerCase().trim();
    const isInterstate = Boolean(
      vendorState && 
      !vendorState.includes("tamil nadu") && 
      vendorState !== "tamil nadu"
    );
    
    const cgst = !isInterstate ? roundMoney(totalGst / 2) : 0;
    const sgst = !isInterstate ? roundMoney(totalGst - cgst) : 0;
    const igst = isInterstate ? totalGst : 0;
    
    const finalTotal = roundMoney(taxableAfterDiscount + totalGst + validFreight);
    const roundoff = 0;

    let appliedAdvance = 0;
    if (useAdvance && selectedVendor && selectedVendor.advanceBalance > 0) {
      appliedAdvance = roundMoney(Math.min(selectedVendor.advanceBalance, finalTotal));
    }
    
    // Payment plan: vendor credit applied, advance paid now (Advance
    // Payment terms), and the balance paid later against delivery / bill.
    // Saving an edit never pays anything: only what was already paid counts.
    const payment = computePaymentPlan({
      total: finalTotal,
      creditApplied: appliedAdvance + alreadyPaid,
      terms: editId ? undefined : paymentTerms,
      plan: advancePlan,
    });
    const balanceDue = payment.payLater;

    return {
      subtotal,
      taxableAfterDiscount,
      totalGst,
      cgst,
      sgst,
      igst,
      discountAmount: validDiscount,
      freightCost: validFreight,
      roundoff,
      total: finalTotal,
      appliedAdvance,
      alreadyPaid,
      advanceNow: payment.payNow,
      advanceNowRequested: payment.payNowRequested,
      amountPayable: payment.payable,
      balanceDue
    };
  }, [items, useAdvance, selectedVendor, discountAmount, freightCost, paymentTerms, advancePlan, alreadyPaid, editId]);

  const errors = useMemo(() => {
    const errs: string[] = [];
    if (!selectedVendor) {
      errs.push("Please select a vendor");
    } else if (selectedVendor.status && selectedVendor.status !== 'ACTIVE') {
      errs.push("This vendor is blocked and cannot be used for Purchase Orders.");
    }
    const dateError = purchaseFormDateError(purchaseDate, expectedDeliveryDate, {editId,originalExpectedDeliveryDate,poStatus});
    if (dateError) errs.push(dateError);
    if (!paymentTerms) errs.push(PAYMENT_TERMS_REQUIRED);
    // Completely blank rows (e.g. an extra empty line) are ignored; partly
    // filled rows must be completed or removed.
    errs.push(...poLineErrors(items));

    const parsedDiscount = Number(discountAmount);
    if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0) {
      errs.push("Discount must be a valid non-negative number.");
    } else if (parsedDiscount > totals.subtotal) {
      errs.push("Discount cannot exceed subtotal.");
    }

    const parsedFreight = Number(freightCost);
    if (!Number.isFinite(parsedFreight) || parsedFreight < 0) {
      errs.push("Freight must be a valid non-negative number.");
    }

    // Advance terms on a new PO: amount, account and mode must be valid.
    // (On an existing PO further advances are recorded from PO details.)
    if (!editId) {
      errs.push(...advancePlanErrors({
        terms: paymentTerms,
        plan: advancePlan,
        payment: { total: totals.total, creditApplied: totals.appliedAdvance, payable: totals.amountPayable, payNow: totals.advanceNow, payNowRequested: totals.advanceNowRequested, payLater: totals.balanceDue, payNowPercent: 0 },
      }));
    }

    return errs;
  }, [selectedVendor, purchaseDate, expectedDeliveryDate, originalExpectedDeliveryDate, poStatus, editId, items, discountAmount, freightCost, totals, paymentTerms, advancePlan]);

  const isValid = errors.length === 0;

  return (
    <PurchaseOrderContext.Provider value={{
      selectedVendor,
      setSelectedVendor,
      items,
      addItem,
      removeItem,
      updateItem,
      useAdvance,
      setUseAdvance,
      notes,
      setNotes,
      totals,
      isValid,
      errors,
      isSubmitting,
      setIsSubmitting,
      editId,
      poNumber,
      setPoNumber,
      invoiceNo,
      setInvoiceNo,
      quotationNo,
      setQuotationNo,
      purchaseDate,
      setPurchaseDate,
      dueDate,
      setDueDate,
      originalExpectedDeliveryDate,
      expectedDeliveryDate,
      setExpectedDeliveryDate,
      warehouseId,
      setWarehouseId,
      purchaseType,
      setPurchaseType,
      isBulkPurchase,
      setIsBulkPurchase,
      paymentTerms,
      setPaymentTerms,
      advancePlan,
      updateAdvancePlan,
      poStatus,
      setPoStatus,
      discountAmount,
      setDiscountAmount,
      freightCost,
      setFreightCost,
      internalNotes,
      setInternalNotes,
      vendorNotes,
      setVendorNotes,
      getVendorPrice,
      autoFilledIds,
      setAutoFilledIds,
      contextMessage,
      setContextMessage,
    }}>
      {children}
    </PurchaseOrderContext.Provider>
  );
}

export function usePurchaseOrder() {
  const context = useContext(PurchaseOrderContext);
  if (context === undefined) {
    throw new Error("usePurchaseOrder must be used within a PurchaseOrderProvider");
  }
  return context;
}
