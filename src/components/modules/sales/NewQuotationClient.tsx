"use client";

import DocumentHeader from "@/components/documents/DocumentHeader";
import BillingSection from "@/components/documents/BillingSection";
import LineItemsTable from "@/components/documents/LineItemsTable";
import DocumentSummary from "@/components/documents/DocumentSummary";
import DocumentOptions from "@/components/documents/DocumentOptions";
import { ChevronDown, Edit3, Settings, Calendar, Plus } from "lucide-react";
import { PurchaseOrderProvider, usePurchaseOrder } from "@/context/PurchaseOrderContext";

function NewQuotationContent() {
  const { quotationNo, setQuotationNo, purchaseDate, setPurchaseDate, dueDate, setDueDate } = usePurchaseOrder();
  return (
    <div className="min-h-screen bg-[#FDFCFD] dark:bg-[#020617] -m-3 sm:-m-4 md:-m-6">
      <DocumentHeader 
        activeStep={1} 
        steps={["Add Quotation Details", "Design & Share (optional)"]} 
      />

      <main className="w-full p-10 space-y-8 pb-32">
        <div className="bg-white dark:bg-[#0A0D14] rounded-3xl border border-[#F0EAF0] dark:border-slate-800 shadow-2xl shadow-purple-100/20 p-10 space-y-12">
          
          <div className="flex flex-col items-center justify-center gap-4 text-center">
            <h1 className="text-4xl font-black text-[#1A1A1A] dark:text-white flex items-center gap-3">
               Quotation <Edit3 size={24} className="text-[#CCC] cursor-pointer hover:text-[#7C3AED] transition-colors" />
            </h1>
            <button className="text-[11px] font-bold text-[#7C3AED] uppercase tracking-widest flex items-center gap-2 hover:underline">
               <Plus size={14} /> Add Subtitle <span className="p-1 px-1.5 rounded bg-orange-100 text-orange-600 text-[8px]">Trial</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
             <div className="space-y-6">
                <div className="flex items-center gap-8">
                   <label className="text-[13px] font-bold text-[#1A1A1A] w-32">Quotation No<span className="text-red-500">*</span></label>
                   <div className="flex-1">
                      <input 
                        type="text" 
                        value={quotationNo}
                        onChange={(e) => setQuotationNo(e.target.value)}
                        placeholder="Enter Quotation Number" 
                        className="w-full text-sm font-medium p-2 border-b border-[#F0EAF0] outline-none focus:border-[#7C3AED] transition-colors placeholder:text-[#BBB]"
                      />
                   </div>
                </div>
                <div className="flex items-center gap-8">
                   <label className="text-[13px] font-bold text-[#1A1A1A] w-32">Quotation Date<span className="text-red-500">*</span></label>
                   <div className="flex-1 relative">
                      <input 
                        type="date" 
                        value={purchaseDate}
                        onChange={(e) => setPurchaseDate(e.target.value)}
                        className="w-full text-sm font-medium p-2 border-b border-[#F0EAF0] outline-none focus:border-[#7C3AED] transition-colors bg-transparent appearance-none cursor-pointer"
                      />
                      <Calendar size={16} className="absolute right-2 top-1/2 -translate-y-1/2 text-[#999] pointer-events-none" />
                   </div>
                </div>
                <div className="flex items-center gap-8">
                   <label className="text-[13px] font-bold text-[#1A1A1A] w-32">Valid Till Date</label>
                   <div className="flex-1 flex items-center gap-4">
                      <div className="flex-1 relative">
                         <input 
                           type="date" 
                           value={dueDate}
                           onChange={(e) => setDueDate(e.target.value)}
                           className="w-full text-sm font-medium p-2 border-b border-[#F0EAF0] outline-none focus:border-[#7C3AED] transition-colors bg-transparent appearance-none cursor-pointer"
                         />
                         <Calendar size={16} className="absolute right-2 top-1/2 -translate-y-1/2 text-[#999] pointer-events-none" />
                      </div>
                      <Settings size={16} className="text-[#999] cursor-pointer hover:text-[#7C3AED]" />
                      <span className="text-xl text-[#EEE] font-thin">|</span>
                      <Plus size={16} className="text-[#999] cursor-pointer hover:text-[#7C3AED]" />
                   </div>
                </div>
             </div>

          </div>

          <BillingSection 
                  fromLabel="Quotation From"
                  toLabel="Quotation For"
                  targetType="client" fromSubLabel={""} toSubLabel={""} 
                              />

          <div className="flex flex-wrap items-center gap-4 pt-8">
             <label className="flex items-center gap-3 cursor-pointer">
                <div className="w-5 h-5 border-2 border-[#F0EAF0] rounded bg-white" />
                <span className="text-sm font-bold text-[#1A1A1A]">Add Shipping Details</span>
             </label>
             <div className="flex-1" />
             <div className="w-48 flex items-center justify-between p-2 border border-[#F0EAF0] rounded-lg text-sm bg-white cursor-pointer hover:border-[#7C3AED]">
                <span className="font-medium text-[#1A1A1A]">Indian Rupee (INR, ₹)</span>
                <ChevronDown size={14} className="text-[#999]" />
             </div>
          </div>

          <LineItemsTable />
          <DocumentSummary />
          <DocumentOptions type="quotation" />
        </div>
      </main>
    </div>
  );
}

export default function NewQuotationClient() {
  return (
    <PurchaseOrderProvider>
      <NewQuotationContent />
    </PurchaseOrderProvider>
  );
}
