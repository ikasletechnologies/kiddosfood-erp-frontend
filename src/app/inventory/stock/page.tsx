"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Boxes, Package, Layers, Plus } from "lucide-react";
import { clsx } from "clsx";
import FinishedGoodsStockClient from "@/components/modules/inventory/FinishedGoodsStockClient";
import RawMaterialStockClient from "@/components/modules/inventory/RawMaterialStockClient";
import SemiFinishedStockClient from "@/components/modules/inventory/SemiFinishedStockClient";
import { FinishedGoodsLowStockProvider, LowStockSettingsButton } from "@/components/modules/inventory/FinishedGoodsLowStockSettings";

const TABS = [
  { id: "FINISHED", label: "Finished Goods", icon: Package },
  { id: "SEMI_FINISHED", label: "Semi-Finished Goods", icon: Layers },
  { id: "RAW", label: "Raw Materials", icon: Boxes },
] as const;

function StockInventoryContent() {
  const searchParams = useSearchParams();
  const typeParam = searchParams.get("type");
  
  const [activeTab, setActiveTab] = useState<"FINISHED" | "SEMI_FINISHED" | "RAW">("FINISHED");

  useEffect(() => {
    if (typeParam) {
      const t = typeParam.toUpperCase();
      if (t === "RAW" || t === "RAW_MATERIAL" || t === "PACKAGING" || t === "ASSETS") {
        setActiveTab("RAW");
      } else if (t === "FINISHED" || t === "FINISHED_GOOD") {
        setActiveTab("FINISHED");
      } else if (t === "SEMI_FINISHED" || t === "SEMI") {
        setActiveTab("SEMI_FINISHED");
      }
    }
  }, [typeParam]);

  return (
    <div className="w-full space-y-5 animate-in fade-in duration-500 p-4 md:p-6">
      {/* ── Page header ── */}
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Inventory & Stock Hub</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">See what is in stock, what is running low and what branches need.</p>
      </div>

      {/* ── Stock type and actions ── */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-slate-200 dark:border-white/10 w-full min-w-0">
        <div className="flex gap-1 max-w-full overflow-x-auto custom-scrollbar">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={clsx(
              "flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold transition-colors",
              activeTab === id
                ? "border-orange-500 text-orange-600 dark:text-orange-400"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            )}
          >
            <Icon size={16} className="shrink-0" />{label}
          </button>
        ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 pb-2">
          {activeTab === "FINISHED" && <LowStockSettingsButton />}
          {activeTab === "FINISHED" && <div id="finished-goods-import-action" className="flex items-stretch" />}
          <Link
            href="/inventory/stock/add"
            className="flex h-10 items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700 transition-colors whitespace-nowrap"
          >
            <Plus size={16} className="shrink-0" />
            <span>Create Item</span>
          </Link>
        </div>
      </div>

      {/* ── Active Module Content ── */}
      {activeTab === "FINISHED" ? (
        <FinishedGoodsStockClient />
      ) : activeTab === "SEMI_FINISHED" ? (
        <SemiFinishedStockClient />
      ) : (
        <RawMaterialStockClient />
      )}
    </div>
  );
}

export default function StockInventoryPage() {
  return <FinishedGoodsLowStockProvider><StockInventoryContent /></FinishedGoodsLowStockProvider>;
}
