"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { X,
  Search as SearchIcon,
  Filter as FilterIcon,
  Calendar as CalendarIcon,
  Printer as PrinterIcon,
  FileText as FileTextIcon,
  User as UserIcon,
  ChevronRight as ChevronRightIcon,
  ArrowLeft as ArrowLeftIcon,
  ArrowUpRight as ArrowUpRightIcon,
  Receipt as ReceiptIcon,
  CreditCard as CreditCardIcon,
  Banknote as BanknoteIcon,
  QrCode as QrCodeIcon,
  History as HistoryIcon,
  Undo2 as Undo2Icon,
  X as XIcon,
  Loader2 as Loader2Icon
} from "lucide-react";
import { clsx } from "clsx";
import { franchiseApi, posApi, salesApi, settingsApi } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { isHqUser } from "@/components/branch/BranchScope";
import { buildReceiptHtml, printReceiptHtml, type ReceiptSeller } from "@/lib/pos-receipt";
import { toast } from "react-hot-toast";
import Link from "next/link";
import { formatDate } from "@/lib/utils";

interface Invoice {
  id: string;
  orderNumber: string;
  totalAmount: number;
  subTotal: number;
  taxAmount: number;
  discountAmount: number;
  paymentMode: 'CASH' | 'UPI' | 'CARD' | 'SPLIT' | 'CREDIT' | string;
  orderType: string;
  status: string;
  createdAt: string;
  customer?: { id?: string; name: string; phone?: string; gstNumber?: string };
  items: any[];
  franchiseId?: string;
  partyType?: string;
  /** Received so far, and what is still to be collected. */
  paid: number;
  balance: number;
}

function normalizeOrder(inv: any): Invoice {
  const rawItems = inv.orderItems ?? inv.items ?? [];
  const items = rawItems.map((item: any) => {
    const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
    const quantity = Number(item.quantity ?? 0);
    return {
      ...item,
      productName: item.productName || item.product?.name || "",
      unitPrice,
      totalPrice: Number(item.totalPrice ?? unitPrice * quantity),
    };
  });

  const paymentModes = Array.from(
    new Set(
      (Array.isArray(inv.payments) ? inv.payments : [])
        .filter((p: any) => !p?.isCancelled)
        .map((p: any) => String(p?.paymentMode || p?.method || "").toUpperCase())
        .filter(Boolean)
    )
  );
  const paymentMode =
    paymentModes.length === 0
      ? (inv.paymentMode || "CREDIT")
      : paymentModes.length === 1
      ? paymentModes[0]
      : "SPLIT";

  const total = Number(inv.totalAmount || 0);
  const live = (p: any) => !p?.isCancelled && p?.status !== "CANCELLED";
  const direct = (inv.payments || []).filter((p: any) => live(p) && p.flow !== "OUT").reduce((s: number, p: any) => s + (Number(p.paidAmount) || 0), 0);
  const shared = (inv.invoice?.allocations || []).filter((a: any) => live(a.payment)).reduce((s: number, a: any) => s + (Number(a.amount) || 0), 0);
  const paid = inv.paymentStatus === "PAID" ? total : Math.min(total, direct + shared);

  return {
    ...inv,
    // Dealers are not Customer records; the bill keeps their name itself.
    customer: inv.customer || (inv.customerName ? { name: inv.customerName } : undefined),
    paid,
    balance: inv.status === "CANCELLED" ? 0 : Math.max(0, Number((total - paid).toFixed(2))),
    orderNumber: inv.orderNumber || inv.invoiceNum || inv.id || '',
    items,
    paymentMode,
  };
}

function InvoicesPageContent() {
  const searchParams = useSearchParams();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  // HQ gets the counter bills of every branch; a branch login only its own.
  const { user } = useAuth();
  const hq = isHqUser(user);
  const [branches, setBranches] = useState<{ id: string; name: string; isHQ?: boolean }[]>([]);
  const [branch, setBranch] = useState("all");
  useEffect(() => {
    if (!hq) return;
    let live = true;
    franchiseApi.getAll()
      .then(res => { if (live) setBranches(Array.isArray(res.data) ? res.data : res.data?.franchises || []); })
      .catch(() => { if (live) toast.error("Could not load the branch names"); });
    return () => { live = false; };
  }, [hq]);
  const branchOf = (inv: Invoice) => {
    const seller = branches.find(b => b.id === inv.franchiseId);
    if (!inv.franchiseId || seller?.isHQ) return { key: "hq", name: "Head Office" };
    return { key: inv.franchiseId, name: seller?.name || (branches.length ? "Other branch" : "") };
  };
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnQtys, setReturnQtys] = useState<Record<number, number>>({});
  const [returnReason, setReturnReason] = useState("");
  const [submittingReturn, setSubmittingReturn] = useState(false);

  useEffect(() => {
    fetchInvoices();
  }, []);

  // Deep-link from the POS-order notification (?id=<orderId>) — auto-select
  // the matching invoice once the list has loaded, instead of landing on an
  // empty "no invoice selected" state with no indication anything happened.
  useEffect(() => {
    const id = searchParams.get("id");
    if (!id || invoices.length === 0) return;
    const match = invoices.find(inv => inv.id === id);
    if (match) setSelectedInvoice(match);
  }, [searchParams, invoices]);

  const fetchInvoices = async () => {
    setLoading(true);
    try {
      const res = await posApi.getOrders({ counter: true });
      const data = res.data?.data || res.data || [];
      const mapped = data.map(normalizeOrder);
      setInvoices(mapped);
    } catch (err) {
      toast.error("Failed to load the bills");
    } finally {
      setLoading(false);
    }
  };

  const filteredInvoices = invoices.filter(inv => (!hq || branch === "all" || branchOf(inv).key === branch) && (
    (inv.orderNumber || '').toLowerCase().includes(search.trim().toLowerCase()) ||
    (inv.customer?.name || '').toLowerCase().includes(search.trim().toLowerCase()) ||
    (inv.customer?.phone || '').includes(search)
  ));

  // The same 80mm bill Counter Billing prints. Cash handed over and change are
  // not stored, so a reprint shows what was received against the bill.
  const [printing, setPrinting] = useState(false);
  const handlePrint = async (inv: Invoice) => {
    if (printing) return;
    setPrinting(true);
    try {
      let seller: ReceiptSeller = {};
      try {
        seller = (await settingsApi.getCompanyProfile(inv.franchiseId)).data || {};
      } catch {
        toast.error("Shop details could not be loaded, so the bill prints without them.");
      }
      const html = buildReceiptHtml({
        invoiceNum: inv.orderNumber,
        partyType: inv.partyType || "CUSTOMER",
        party: inv.customer,
        items: inv.items.map(i => ({ name: i.productName || "Item", quantity: Number(i.quantity) || 0, price: i.unitPrice })),
        subtotal: Number(inv.subTotal) || 0,
        gst: Number(inv.taxAmount) || 0,
        discount: Number(inv.discountAmount) || 0,
        deliveryCharge: 0,
        total: Number(inv.totalAmount) || 0,
        paymentMode: inv.paymentMode,
        isCredit: false,
        paidNow: inv.paid,
        balanceDue: inv.balance,
        tendered: inv.paid,
        timestamp: inv.createdAt,
        cancelled: inv.status === "CANCELLED",
      }, seller);
      if (!printReceiptHtml(html)) toast.error("Could not open the print dialog. Press Print again.");
    } finally {
      setPrinting(false);
    }
  };

  const getPaymentIcon = (mode: string) => {
    if (mode === 'CASH') return <BanknoteIcon size={14} className="text-emerald-500" />;
    if (mode === 'UPI') return <QrCodeIcon size={14} className="text-blue-500" />;
    return <CreditCardIcon size={14} className="text-violet-500" />;
  };

  const openReturnModal = () => {
    if (!selectedInvoice) return;
    setReturnQtys({});
    setReturnReason("");
    setShowReturnModal(true);
  };

  const handleSubmitReturn = async () => {
    if (!selectedInvoice) return;
    const items = (selectedInvoice.items || [])
      .map((item, idx) => ({ item, qty: returnQtys[idx] || 0 }))
      .filter(({ qty }) => qty > 0)
      .map(({ item, qty }) => ({
        productId: item.productId,
        productName: item.productName || item.product?.name || "Item",
        quantity: qty,
        rate: item.unitPrice ?? item.price ?? 0,
      }));

    if (items.length === 0) { toast.error("Select at least one item to return"); return; }
    if (!returnReason.trim()) { toast.error("Please enter a reason for the return"); return; }

    setSubmittingReturn(true);
    try {
      await salesApi.createReturn({
        posOrderId: selectedInvoice.id,
        customerId: selectedInvoice.customer?.id,
        reason: returnReason,
        items,
      });
      toast.success("Return created — pending approval");
      setShowReturnModal(false);
    } catch (e: any) {
      toast.error(e.response?.data?.error || "Failed to create return");
    } finally {
      setSubmittingReturn(false);
    }
  };

  return (
    <div className="w-full h-[calc(100vh-100px)] flex flex-col space-y-6 py-6 px-4 animate-in fade-in duration-700">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 bg-white dark:bg-card/40 p-8 rounded-[40px] border border-slate-100 dark:border-white/5 shadow-2xl shadow-black/[0.03]">
        <div className="flex items-center gap-3">
          <Link
            href="/pos"
            className="p-2 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl hover:bg-slate-100 transition-all text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
          >
            <ArrowLeftIcon size={14} className="text-slate-500" />
            <span>Back to Counter Billing</span>
          </Link>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Bill History</h1>
        </div>

        <div className="flex flex-wrap items-center gap-4">
           {hq && (
             <select
               aria-label="Branch"
               value={branch}
               onChange={e => { setBranch(e.target.value); setSelectedInvoice(null); }}
               className="px-4 py-3.5 bg-slate-50 dark:bg-[#13151f] border border-slate-100 dark:border-white/10 rounded-2xl text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-orange-500"
             >
               <option value="all">All branches</option>
               <option value="hq">Head Office</option>
               {branches.filter(b => !b.isHQ).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
             </select>
           )}
           <div className="relative group min-w-[240px] flex-1 lg:min-w-[300px]">
              <SearchIcon size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-orange-500 transition-colors" />
              <input aria-label="Search Invoice #, Customer" 
                type="text" 
                placeholder="Search Invoice #, Customer..." 
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-11 pr-4 py-3.5 bg-slate-50 dark:bg-white/5 border border-slate-100 dark:border-white/10 rounded-2xl text-xs font-bold text-slate-900 placeholder:text-slate-400 outline-none focus:border-orange-500 transition-all" 
              />
            {search && (
              <X 
                size={14} 
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer hover:text-slate-600 transition-colors" 
                onClick={() => setSearch("")} 
              />
            )}
           </div>
           <button onClick={fetchInvoices} className="p-3.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-2xl text-slate-500 hover:text-orange-500 hover:bg-orange-50 transition-all shadow-sm">
             <HistoryIcon size={18} />
           </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-8 overflow-hidden">
        {/* List */}
        <div className="lg:col-span-2 bg-white dark:bg-card/40 rounded-[40px] border border-slate-100 dark:border-white/5 shadow-2xl shadow-black/[0.03] overflow-hidden flex flex-col">
           <div className="overflow-x-auto flex-1 scrollbar-none">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-white/80 dark:bg-[#12141c]/80 backdrop-blur-md z-10 border-b border-slate-50 dark:border-white/5">
                  <tr className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">
                    <th className="px-8 py-6 text-center">#</th>
                    <th className="px-8 py-6">Customer</th>
                    <th className="px-8 py-6">Mode</th>
                    <th className="px-8 py-6">Amount</th>
                    <th className="px-8 py-6">Date</th>
                    <th className="px-8 py-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50 dark:divide-white/5">
                  {loading ? (
                    Array.from({ length: 6 }).map((_, i) => (
                      <tr key={i} className="animate-pulse">
                        <td colSpan={6} className="px-8 py-4"><div className="h-10 bg-slate-50 dark:bg-white/5 rounded-2xl w-full" /></td>
                      </tr>
                    ))
                  ) : filteredInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-8 py-20 text-center">
                        <div className="flex flex-col items-center gap-4 opacity-30">
                          <FileTextIcon size={48} />
                          <p className="text-xs font-black uppercase tracking-widest">No invoices found</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredInvoices.map(invoice => (
                      <tr key={invoice.id} onClick={() => setSelectedInvoice(invoice)}
                        className={clsx("group hover:bg-slate-50/50 dark:hover:bg-white/[0.02] cursor-pointer transition-all", 
                          selectedInvoice?.id === invoice.id ? "bg-orange-50/50 dark:bg-orange-500/5" : "")}>
                        <td className="px-8 py-5 text-center">
                          <span className="text-[10px] font-black text-slate-400 uppercase tracking-tighter">
                            {(invoice.orderNumber || '').split('-').pop()}
                          </span>
                        </td>
                        <td className="px-8 py-5">
                           <div className="flex items-center gap-3">
                              <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/5 flex items-center justify-center text-slate-400 group-hover:bg-orange-100 group-hover:text-orange-500 transition-all">
                                <UserIcon size={16} />
                              </div>
                              <div>
                                <p className="text-xs font-black text-slate-900 dark:text-white uppercase truncate max-w-[120px]">{invoice.customer?.name || "Walk-in"}</p>
                                <p className="text-[9px] font-bold text-slate-400 mt-0.5">{invoice.customer?.phone || "Counter Sale"}</p>
                                {hq && branchOf(invoice).name && <p className="text-[11px] font-bold text-orange-600 dark:text-orange-400 mt-0.5">{branchOf(invoice).name}</p>}
                              </div>
                           </div>
                        </td>
                        <td className="px-8 py-5">
                           <div className="flex items-center gap-2 px-2.5 py-1.5 bg-slate-50 dark:bg-white/5 rounded-lg border border-slate-100 dark:border-white/5 w-fit">
                              {getPaymentIcon(invoice.paymentMode)}
                              <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest">{invoice.paymentMode}</span>
                           </div>
                        </td>
                        <td className="px-8 py-5">
                           <span className="text-sm font-black text-slate-900 dark:text-white">₹{(invoice.totalAmount ?? 0).toLocaleString()}</span>
                           {invoice.status === "CANCELLED"
                             ? <p className="text-[11px] font-bold text-slate-400 mt-0.5">Cancelled</p>
                             : invoice.balance > 0 && <p className="text-[11px] font-bold text-rose-600 mt-0.5">Due ₹{invoice.balance.toLocaleString("en-IN")}</p>}
                        </td>
                        <td className="px-8 py-5 text-slate-500 font-bold text-[11px]">
                           {formatDate(invoice.createdAt)}
                        </td>
                        <td className="px-8 py-5 text-right">
                           <button className="p-2 text-slate-300 hover:text-orange-500 transition-all">
                              <ArrowUpRightIcon size={18} />
                           </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
           </div>
        </div>

        {/* Details Panel */}
        <div className="bg-white dark:bg-card/40 rounded-[40px] border border-slate-100 dark:border-white/5 shadow-2xl shadow-black/[0.03] flex flex-col overflow-hidden">
          {selectedInvoice ? (
            <div className="flex-1 flex flex-col h-full animate-in slide-in-from-right-4 duration-500">
               <div className="p-8 border-b border-slate-50 dark:border-white/5 shrink-0">
                  <div className="flex items-center justify-between mb-6">
                    <span className="px-3 py-1 bg-orange-100 dark:bg-orange-500/10 text-orange-600 text-[10px] font-black rounded-lg uppercase tracking-widest">
                      Invoice Detailed
                    </span>
                    <div className="flex gap-2">
                       <button
                         onClick={openReturnModal}
                         className="px-3 py-2.5 bg-rose-50 dark:bg-rose-500/10 border border-rose-100 dark:border-rose-500/20 rounded-xl text-rose-600 hover:bg-rose-100 transition-all flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest"
                         title="Create Return"
                       >
                         <Undo2Icon size={14} /> Return
                       </button>
                       <button
                         onClick={() => handlePrint(selectedInvoice)}
                         disabled={printing}
                         className="px-3 py-2.5 bg-blue-600 hover:bg-blue-700 rounded-xl text-white transition-all flex items-center gap-1.5 text-xs font-bold disabled:opacity-50"
                       >
                         {printing ? <Loader2Icon size={14} className="animate-spin" /> : <PrinterIcon size={14} />} Print
                       </button>
                    </div>
                  </div>
                  <h2 className="text-2xl font-black text-slate-900 dark:text-white uppercase tracking-tighter">{selectedInvoice.orderNumber || selectedInvoice.id}</h2>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-2">Placed on {new Date(selectedInvoice.createdAt).toLocaleString()}</p>
                  {hq && branchOf(selectedInvoice).name && <p className="text-xs font-bold text-orange-600 dark:text-orange-400 mt-1">Billed by {branchOf(selectedInvoice).name}</p>}
               </div>

               <div className="flex-1 overflow-y-auto p-8 space-y-8 scrollbar-none">
                  {/* Customer Info */}
                  <div className="grid grid-cols-2 gap-6">
                     <div className="space-y-1">
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Customer Detail</p>
                        <p className="text-xs font-black text-slate-900 dark:text-white uppercase">{selectedInvoice.customer?.name || "Walk-in"}</p>
                        <p className="text-[10px] font-bold text-slate-500">{selectedInvoice.customer?.phone || "No phone linked"}</p>
                     </div>
                     <div className="space-y-1 text-right">
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Payment Source</p>
                        <p className="text-xs font-black text-slate-900 dark:text-white uppercase">{selectedInvoice.paymentMode}</p>
                        <p className="text-[10px] font-bold text-slate-500">{(selectedInvoice.orderType || "").toUpperCase()}</p>
                     </div>
                  </div>

                  {/* Items List */}
                  <div className="space-y-4">
                     <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Invoice Line Items</p>
                     <div className="space-y-2">
                        {selectedInvoice.items?.map((item, i) => (
                           <div key={i} className="flex justify-between items-center p-4 bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-100 dark:border-white/5">
                              <div>
                                 <p className="text-[11px] font-black text-slate-900 dark:text-white uppercase line-clamp-1">{item.productName || item.product?.name || "Product Item"}</p>
                                 <p className="text-[10px] font-bold text-slate-400 mt-1">₹{item.unitPrice ?? item.price ?? 0} × {item.quantity}</p>
                              </div>
                              <p className="text-xs font-black text-slate-900 dark:text-white">₹{(item.totalPrice ?? (Number(item.unitPrice ?? item.price ?? 0) * Number(item.quantity ?? 0))).toLocaleString()}</p>
                           </div>
                        ))}
                     </div>
                  </div>

                  {/* Totals Summary */}
                  <div className="bg-slate-900 dark:bg-orange-500 p-8 rounded-[32px] text-white space-y-4 shadow-xl shadow-black/5">
                     <div className="flex justify-between text-[11px] font-black uppercase tracking-widest opacity-60">
                        <span>Subtotal</span>
                        <span>₹{(selectedInvoice.subTotal ?? 0).toLocaleString()}</span>
                     </div>
                     <div className="flex justify-between text-[11px] font-black uppercase tracking-widest opacity-60">
                        <span>GST / Tax</span>
                        <span>₹{(selectedInvoice.taxAmount ?? 0).toLocaleString()}</span>
                     </div>
                     {selectedInvoice.discountAmount > 0 && (
                        <div className="flex justify-between text-[11px] font-black uppercase tracking-widest text-orange-200">
                           <span>Discount Applied</span>
                           <span>- ₹{selectedInvoice.discountAmount.toLocaleString()}</span>
                        </div>
                     )}
                     <div className="pt-4 border-t border-white/10 flex justify-between items-end">
                        <p className="text-[10px] font-black uppercase tracking-[0.2em] opacity-60">Final Total</p>
                        <p className="text-3xl font-black tabular-nums tracking-tighter">₹{(selectedInvoice.totalAmount ?? 0).toLocaleString()}</p>
                     </div>
                     {selectedInvoice.balance > 0 && (
                       <div className="space-y-1 text-sm font-bold">
                         <div className="flex justify-between"><span>Received</span><span>₹{selectedInvoice.paid.toLocaleString("en-IN")}</span></div>
                         <div className="flex justify-between"><span>Balance due</span><span>₹{selectedInvoice.balance.toLocaleString("en-IN")}</span></div>
                       </div>
                     )}
                  </div>
               </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center space-y-6 opacity-40">
               <div className="w-24 h-24 bg-slate-100 dark:bg-white/5 rounded-3xl flex items-center justify-center">
                  <FileTextIcon size={40} className="text-slate-300" />
               </div>
               <div>
                  <p className="text-sm font-black uppercase tracking-widest text-slate-900 dark:text-white">Select Invoice</p>
                  <p className="text-[10px] font-bold text-slate-500 mt-2">Choose a transaction record from the list to view full breakdown and items</p>
               </div>
            </div>
          )}
        </div>
      </div>

      {/* Create Return Modal */}
      {showReturnModal && selectedInvoice && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="px-8 py-6 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black uppercase tracking-widest flex items-center gap-2">
                  <Undo2Icon size={18} /> Create Return
                </h2>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{selectedInvoice.orderNumber || selectedInvoice.id}</p>
              </div>
              <button type="button" onClick={() => setShowReturnModal(false)} className="p-2 hover:bg-white/10 rounded-xl transition-all">
                <XIcon size={20} />
              </button>
            </div>
            <div className="p-8 space-y-5 max-h-[60vh] overflow-y-auto">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Choose how many units of each item are being returned.
              </p>
              <div className="space-y-3">
                {(selectedInvoice.items || []).map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-4 p-4 bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-100 dark:border-white/10">
                    <div>
                      <p className="text-xs font-black text-slate-900 dark:text-white uppercase">{item.productName || item.product?.name || "Item"}</p>
                      <p className="text-[10px] font-bold text-slate-400">Sold qty: {item.quantity} · ₹{item.unitPrice ?? item.price ?? 0}/unit</p>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={item.quantity}
                      value={returnQtys[idx] || 0}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(item.quantity, Number(e.target.value)));
                        setReturnQtys((prev) => ({ ...prev, [idx]: val }));
                      }}
                      className="w-20 px-3 py-2 text-center bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 rounded-xl font-bold text-sm outline-none focus:border-rose-500 transition-all"
                    />
                  </div>
                ))}
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Reason *</label>
                <textarea
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="e.g. Customer changed mind, damaged item..."
                  rows={2}
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-2xl text-sm outline-none focus:border-rose-500 transition-all resize-none"
                />
              </div>
            </div>
            <div className="p-8 bg-slate-50 dark:bg-white/5 flex gap-3">
              <button type="button" onClick={() => setShowReturnModal(false)} className="flex-1 py-4 border border-slate-200 dark:border-white/10 rounded-2xl text-xs font-black uppercase tracking-widest text-slate-500 hover:bg-slate-100 transition-all">
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmitReturn}
                disabled={submittingReturn}
                className="flex-[2] py-4 bg-rose-500 hover:bg-rose-600 disabled:bg-slate-300 text-white rounded-2xl text-xs font-black uppercase tracking-widest flex items-center justify-center gap-3 shadow-lg shadow-rose-500/20 transition-all">
                {submittingReturn ? <Loader2Icon size={18} className="animate-spin" /> : <Undo2Icon size={18} />}
                {submittingReturn ? "Submitting..." : "Submit Return"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function InvoicesPage() {
  return (
    <Suspense fallback={<div className="p-20 text-center font-black uppercase tracking-widest text-slate-400">Loading Invoices...</div>}>
      <InvoicesPageContent />
    </Suspense>
  );
}
