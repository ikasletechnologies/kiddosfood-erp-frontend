"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Package,
  TrendingUp,
  AlertTriangle,
  IndianRupee,
  CreditCard,
  Building2,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Wallet,
  Zap,
  Factory,
  Plus,
  Send,
  RefreshCw,
  Landmark,
  Target,
  ShieldAlert,
  Receipt,
  Clock,
  X,
  Layers3,
  UserRound,
  ArrowRight,
  ShoppingCart,
  ClipboardList
} from "lucide-react";
import { clsx } from "clsx";
import { dashboardApi, franchiseApi } from "@/lib/api";
import { useLatestRequest } from "@/lib/hooks/useSearch";
import { formatCurrency } from "@/lib/utils";
import {
  KPICard,
  BusinessPerformanceChart,
  PremiumFilter,
} from "@/components/dashboard/DashboardComponents";
import { DateRangePickerModal } from "@/components/dashboard/DateRangePickerModal";
import { DrillDownItem } from "@/components/dashboard/DrillDownDrawer";
import { DashboardSkeleton } from "@/components/dashboard/DashboardSkeleton";
import FranchiseWaitingCard from "@/components/dashboard/FranchiseWaitingCard";
import toast from "react-hot-toast";

export default function Dashboard() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshedTime, setLastRefreshedTime] = useState<string>("");

  // Period Filter
  const [period, setPeriod] = useState("today");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);

  // Outlet Filter
  const [selectedOutletId, setSelectedOutletId] = useState("all");
  const [selectedOutletName, setSelectedOutletName] = useState("All Outlets (HQ)");
  const [outlets, setOutlets] = useState<any[]>([]);
  const [outletDropdownOpen, setOutletDropdownOpen] = useState(false);
  const [outletSearch, setOutletSearch] = useState("");
  const outletDropdownRef = useRef<HTMLDivElement>(null);

  // Export Dropdown
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const exportDropdownRef = useRef<HTMLDivElement>(null);

  const fetchOutlets = useCallback(async () => {
    try {
      const res = await franchiseApi.getAll();
      // Franchise.isHQ is the one real definition of HQ (see
      // FranchiseService.getHqFranchise) — not a name/id guess. The
      // "Distribution Center" name exclusion is a separate, unrelated
      // demo-data filter and is left as-is.
      const cleanList = (res.data ?? []).filter(
        (f: any) =>
          !f.isHQ &&
          !f.name?.includes("Distribution Center")
      );
      setOutlets(cleanList);
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    fetchOutlets();
    setLastRefreshedTime(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
  }, [fetchOutlets]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (outletDropdownRef.current && !outletDropdownRef.current.contains(e.target as Node)) {
        setOutletDropdownOpen(false);
      }
      if (exportDropdownRef.current && !exportDropdownRef.current.contains(e.target as Node)) {
        setExportDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const beginDashboardLoad = useLatestRequest();

  const fetchDashboard = useCallback(
    (manual = false) => {
      // A slower answer for an earlier period or outlet must not replace this one.
      const req = beginDashboardLoad();
      if (manual) setIsRefreshing(true);
      else setLoading(true);

      let endDateStr = new Date().toISOString();
      let startDateStr = new Date().toISOString();

      if (period === "custom" && customStartDate && customEndDate) {
        // customStartDate/customEndDate are plain "yyyy-MM-dd" strings from a
        // date input. `new Date("yyyy-MM-dd")` parses as UTC midnight, not
        // local midnight — for IST that shifts both boundaries ~5.5 hours,
        // silently dropping early-morning/late-evening transactions on the
        // selected start/end days. Parsing the parts explicitly and building
        // the Date in local time (like the today/week/month branch already
        // does via setHours) avoids that shift.
        const [sy, sm, sd] = customStartDate.split("-").map(Number);
        const [ey, em, ed] = customEndDate.split("-").map(Number);
        startDateStr = new Date(sy, sm - 1, sd, 0, 0, 0, 0).toISOString();
        endDateStr = new Date(ey, em - 1, ed, 23, 59, 59, 999).toISOString();
      } else {
        let startDate = new Date();
        if (period === "today") startDate.setHours(0, 0, 0, 0);
        else if (period === "week") startDate.setDate(startDate.getDate() - 7);
        else if (period === "month") startDate.setMonth(startDate.getMonth() - 1);
        else startDate.setFullYear(2020);
        startDateStr = startDate.toISOString();
      }

      dashboardApi
        .getSummary({
          startDate: startDateStr,
          endDate: endDateStr,
          period,
          ...(selectedOutletId !== "all" ? { franchiseId: selectedOutletId } : {}),
        })
        .then((res) => {
          if (!req.isLatest()) return;
          setData(res.data);
          setError(null);
          setLastRefreshedTime(
            new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          );
        })
        .catch((err) => {
          if (req.isLatest()) setError(err.response?.data?.error || "Failed to load dashboard telemetry.");
        })
        .finally(() => {
          if (!req.isLatest()) return;
          setLoading(false);
          setIsRefreshing(false);
        });
    },
    [period, customStartDate, customEndDate, selectedOutletId, beginDashboardLoad]
  );

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handlePeriodChange = (val: string) => {
    if (val === "custom") {
      setIsDatePickerOpen(true);
    } else {
      setPeriod(val);
    }
  };

  const handleApplyCustomDates = (start: string, end: string, presetLabel?: string) => {
    setCustomStartDate(start);
    setCustomEndDate(end);
    setPeriod("custom");
    toast.success(`Date filter: ${presetLabel || `${start} to ${end}`}`);
  };

  const getExportRows = () => {
    const s = data?.stats || {};
    const rows: [string, string][] = [
      ["Report Type", "Executive Dashboard Telemetry"],
      ["Report Generated", new Date().toLocaleString()],
      ["Outlet Scope", selectedOutletName],
      ["Time Period", period.toUpperCase()],
      ["Today Revenue", formatCurrency(s.revenueToday || 0)],
      ["Today Orders Count", String(s.orderCountToday || 0)],
      ["Net Profit", formatCurrency(s.netProfit || 0)],
      ["P&L Revenue", formatCurrency(s.pnlRevenue || 0)],
      ["P&L Expenses", formatCurrency(s.pnlExpenses || 0)],
      ["Total Inventory Value", formatCurrency(s.inventoryValue || 0)],
      ["Active Inventory SKUs", String(s.inventoryItemCount || 0)],
      ["Daily Cash Position", formatCurrency(s.dailyCashPosition || 0)],
      ["Today Cash/UPI Collection", formatCurrency(s.todayCollection || 0)],
      ["Pending Customer Receivables", formatCurrency(s.totalReceivables || 0)],
      ["Overdue Dealer Accounts Count", String(s.overdueDealersCount || 0)],
      ["Pending Vendor Payables", formatCurrency(s.vendorPayables || 0)],
      ["Production Output Quantity", `${(s.productionQuantity || 0).toLocaleString()} units`],
      ["Production Yield Rate", s.yieldPercentage != null ? `${s.yieldPercentage}%` : "No data"],
      ["Recorded Wastage / Scrap", `${(s.wastage || 0).toLocaleString()} units`],
    ];

    return rows;
  };

  const handleExportExcel = () => {
    setExportDropdownOpen(false);
    const rows = getExportRows();
    const csvContent = [
      "Metric / KPI,Recorded Telemetry Value",
      ...rows.map(([label, value]) => `"${String(label).replace(/"/g, '""')}","${String(value).replace(/"/g, '""')}"`),
    ].join("\n");
    // Excel opens a .csv using the system's ANSI codepage unless a UTF-8 BOM
    // is present — without it, the 3-byte UTF-8 encoding of ₹ (E2 82 B9) gets
    // misread as three separate Latin-1 characters ("â‚¹"). The BOM tells
    // Excel to actually decode the file as UTF-8. Numeric values themselves
    // are untouched — this only fixes how the ₹ glyph decodes.
    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement("a");
    downloadAnchor.href = url;
    const scopeSlug = selectedOutletName.toLowerCase().replace(/[^a-z0-9]/g, "_").replace(/__+/g, "_");
    downloadAnchor.download = `Kiddos_ERP_Executive_Dashboard_${scopeSlug}_${period}.csv`;
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    URL.revokeObjectURL(url);
    toast.success("Executive Dashboard CSV report downloaded!");
  };

  const handleExportPDF = () => {
    setExportDropdownOpen(false);
    const rows = getExportRows();
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Please allow pop-ups to export as PDF");
      return;
    }
    const recentPurchases = data?.recentPurchases || [];
    const recentB2B = data?.recentB2BSales || [];
    const topSellers = data?.topSellers || [];
    const lowStock = data?.lowStock || [];

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Kiddos ERP — Executive Report (${selectedOutletName} - ${period.toUpperCase()})</title>
          <style>
            @media print {
              body { margin: 0; padding: 20px; font-size: 11px; }
              .no-print { display: none !important; }
              .page-break { page-break-before: always; }
            }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              padding: 32px;
              color: #0f172a;
              background: #fff;
              line-height: 1.4;
            }
            .header-bar {
              border-bottom: 2px solid #F58220;
              padding-bottom: 12px;
              margin-bottom: 20px;
              display: flex;
              justify-content: space-between;
              align-items: flex-end;
            }
            h1 { font-size: 18px; font-weight: 800; text-transform: uppercase; margin: 0 0 4px 0; color: #0f172a; }
            .meta { font-size: 11px; color: #64748b; margin: 0; }
            .badge { display: inline-block; background: #fff7ed; color: #ea580c; border: 1px solid #fed7aa; padding: 3px 8px; border-radius: 6px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; margin-bottom: 24px; font-size: 11px; }
            th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
            th { text-transform: uppercase; font-size: 10px; color: #475569; background: #f8fafc; font-weight: 700; }
            td:last-child { text-align: right; font-weight: 700; }
            th:last-child { text-align: right; }
            .section-title { font-size: 12px; font-weight: 700; text-transform: uppercase; color: #334155; margin-top: 20px; margin-bottom: 6px; }
            .print-btn { background: #F58220; color: #fff; border: none; padding: 8px 16px; border-radius: 8px; font-weight: 700; cursor: pointer; font-size: 12px; }
            .print-btn:hover { background: #ea580c; }
          </style>
        </head>
        <body>
          <div class="no-print" style="margin-bottom: 16px; display: flex; justify-content: flex-end;">
            <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
          </div>
          <div class="header-bar">
            <div>
              <h1>Kiddos Foods — Executive Dashboard Report</h1>
              <p class="meta">Scope: <strong>${selectedOutletName}</strong> | Period: <strong>${period.toUpperCase()}</strong> | Generated: ${new Date().toLocaleString()}</p>
            </div>
            <div>
              <span class="badge">Official ERP Telemetry</span>
            </div>
          </div>

          <div class="section-title">Core Performance & Financial Metrics</div>
          <table>
            <thead>
              <tr><th>Metric / Operational Indicator</th><th>Recorded Value</th></tr>
            </thead>
            <tbody>
              ${rows.map(([label, value]) => `<tr><td>${label}</td><td>${value}</td></tr>`).join("")}
            </tbody>
          </table>

          ${topSellers.length > 0 ? `
            <div class="section-title">Top Selling Products</div>
            <table>
              <thead><tr><th>Product Name</th><th>Units Sold</th></tr></thead>
              <tbody>
                ${topSellers.map((p: any) => `<tr><td>${p.name}</td><td>${p.value} ${p.unit || "units"}</td></tr>`).join("")}
              </tbody>
            </table>
          ` : ""}

          ${lowStock.length > 0 ? `
            <div class="section-title">Stock Alert & Reorder Items</div>
            <table>
              <thead><tr><th>Item SKU / Material</th><th>Current Stock</th></tr></thead>
              <tbody>
                ${lowStock.map((p: any) => `<tr><td>${p.name}</td><td>${p.currentStock} ${p.unit || "KG"}</td></tr>`).join("")}
              </tbody>
            </table>
          ` : ""}

          <div style="margin-top: 30px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #94a3b8; text-align: center;">
            Kiddos Foods Enterprise ERP System • Confidential Business Telemetry Report
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 400);
    toast.success("Preparing printable PDF report...");
  };

  if (error) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-4">
        <div className="bg-white dark:bg-[#12141c] p-8 rounded-2xl border border-rose-200 dark:border-rose-500/20 shadow-lg text-center max-w-md space-y-4">
          <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
            <AlertTriangle size={24} />
          </div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
            Connection Error
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">{error}</p>
          <button
            onClick={() => {
              setError(null);
              fetchDashboard();
            }}
            className="px-5 py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-all"
          >
            Re-sync Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (loading && !data) {
    return <DashboardSkeleton />;
  }

  const stats = data?.stats;

  // ── CORE EXECUTIVE KPIs ──
  const generalKPIs: DrillDownItem[] = [
    {
      title: "TODAY REVENUE",
      value: formatCurrency(stats?.revenueToday || 0),
      icon: Zap,
      colorClass: "orange",
      insight: stats?.orderCountToday ? `${stats.orderCountToday} Orders Today` : "",
      href: "/sales/invoices",
    },
    {
      title: "NET PROFIT",
      // Backend value only (FinanceService.getProfitAndLoss) — this is the
      // same figure the P&L report shows for the same scope/date range, not
      // a client-side totalSales-totalPurchase guess.
      value: formatCurrency(stats?.netProfit || 0),
      icon: TrendingUp,
      colorClass: "emerald",
      insight: stats?.pnlRevenue > 0 ? `Net Margin: ${(((stats.netProfit || 0) / stats.pnlRevenue) * 100).toFixed(1)}%` : "",
      href: "/reports?parent=financial&report=Profit And Loss",
      breakdown: [
        { label: "Revenue", value: formatCurrency(stats?.pnlRevenue || 0) },
        { label: "Expenses", value: formatCurrency(stats?.pnlExpenses || 0) },
        { label: "Gross Profit", value: formatCurrency(stats?.grossProfit || 0) },
      ],
    },
    {
      title: "INVENTORY VALUE",
      value: formatCurrency(stats?.inventoryValue || 0),
      icon: Package,
      colorClass: "blue",
      insight: stats?.inventoryItemCount ? `${stats.inventoryItemCount} Active SKUs` : "",
      href: "/inventory/stock-value",
    },
    {
      title: "PRODUCTION QUANTITY",
      value: `${(stats?.productionQuantity || 0).toLocaleString()} Units`,
      icon: Factory,
      colorClass: "purple",
      insight: stats?.yieldPercentage != null ? `Yield Rate: ${stats.yieldPercentage}%` : "No production data for this period",
      href: "/production/batches",
    },
  ];

  // ── FINANCIAL & PRODUCTION KPIs ──
  const secondaryKPIs: DrillDownItem[] = [
    {
      title: "CASH POSITION",
      value: formatCurrency(stats?.dailyCashPosition || 0),
      icon: Landmark,
      colorClass: "blue",
      insight: "",
      href: "/accounting/cash-flow",
    },
    {
      title: "PENDING RECEIVABLES",
      // Company-/outlet-wide outstanding across all customers, dealers and
      // franchises (FinanceService.getAllPartiesData, datasetType RECEIVABLE)
      // — not the dealer-only subset `outstandingAmount` carries (that field
      // stays as-is for the Franchise Dashboard's dealer-collections widget).
      value: formatCurrency(stats?.totalReceivables || 0),
      icon: Wallet,
      colorClass: "amber",
      insight: stats?.overdueDealersCount ? `${stats.overdueDealersCount} Overdue Dealer Accounts` : "",
      href: "/accounting/receivables",
    },
    {
      title: "VENDOR PAYABLES",
      value: formatCurrency(stats?.vendorPayables || 0),
      icon: CreditCard,
      colorClass: "rose",
      insight: "",
      href: "/vendors",
    },
    {
      title: "PRODUCTION (TODAY)",
      value: `${(stats?.productionQuantity || 0).toLocaleString()} Units`,
      icon: Factory,
      colorClass: "indigo",
      // yieldPercentage is null (not 0) when there was no completed
      // production in this window — must not be shown as a fake 100%, which
      // would hide a real 0% yield (production failure) as if it were perfect.
      insight: "Open production batches",
      href: "/production/batches",
    },
  ];

  // Chart data — profit comes straight from the backend bucket (already
  // sales-purchase computed server-side), not recomputed here.
  const chartData = (data?.historicalSales || []).map((s: any) => ({
    date: s.date,
    sales: s.sales || 0,
    orders: s.orders,
    purchase: s.purchase || 0,
    profit: s.profit || 0,
  }));

  const distributionValues = [
    { label: "Sales", value: chartData.reduce((sum: number, point: any) => sum + Number(point.sales || 0), 0), color: "#10b981" },
    { label: "Procurement", value: chartData.reduce((sum: number, point: any) => sum + Number(point.purchase || 0), 0), color: "#3b82f6" },
    { label: "Profit", value: chartData.reduce((sum: number, point: any) => sum + Math.max(0, Number(point.profit || 0)), 0), color: "#f97316" },
  ];
  const distributionTotal = distributionValues.reduce((sum, item) => sum + item.value, 0);
  let distributionCursor = 0;
  const distributionGradient = distributionTotal > 0
    ? `conic-gradient(${distributionValues.map((item) => {
        const start = distributionCursor;
        distributionCursor += (item.value / distributionTotal) * 100;
        return `${item.color} ${start}% ${distributionCursor}%`;
      }).join(", ")})`
    : "conic-gradient(#e2e8f0 0 100%)";

  const ledgerLinks = [
    { label: "Recent Production Report", href: "/production/batches", icon: Factory, tone: "text-purple-600 bg-purple-50 dark:bg-purple-950/30" },
    { label: "Recent Purchase Report", href: "/purchases/orders", icon: ShoppingCart, tone: "text-orange-600 bg-orange-50 dark:bg-orange-950/30" },
    { label: "Recent Sales Report", href: "/sales/invoices", icon: TrendingUp, tone: "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30" },
    { label: "Recent Stock Ledger", href: "/inventory/raw-material-stock", icon: Layers3, tone: "text-blue-600 bg-blue-50 dark:bg-blue-950/30" },
    { label: "Recent Receivable Ledger", href: "/accounting/receivables", icon: UserRound, tone: "text-pink-600 bg-pink-50 dark:bg-pink-950/30" },
    { label: "Recent Payable Ledger", href: "/vendors", icon: ClipboardList, tone: "text-amber-600 bg-amber-50 dark:bg-amber-950/30" },
  ];

  const filteredOutletList = outlets.filter((o) =>
    o.name?.toLowerCase().includes(outletSearch.trim().toLowerCase())
  );

  return (
    <div className="min-h-full space-y-4 animate-in fade-in duration-200">
      {/* ── 1. TOP ACTION TOOLBAR ── */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-3 shadow-sm dark:border-white/10 dark:bg-[#12141c]/80">
        {/* Left / Scope Controls (Refresh, Outlet Selector, Export) */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Refresh button */}
          <button
            type="button"
            onClick={() => fetchDashboard(true)}
            className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors flex items-center gap-1.5 text-xs font-bold shrink-0"
            title="Refresh telemetry"
          >
            <RefreshCw
              size={13}
              className={clsx("transition-transform shrink-0", isRefreshing && "animate-spin text-[#F58220]")}
            />
            <span>Refresh</span>
          </button>

          {/* Outlet Dropdown */}
          <div className="relative" ref={outletDropdownRef}>
            <button
              type="button"
              onClick={() => setOutletDropdownOpen((o) => !o)}
              className="px-2.5 sm:px-3 py-1.5 bg-white dark:bg-[#12141c] border border-slate-200 dark:border-white/10 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 shadow-sm hover:border-[#F58220] transition-all flex items-center gap-1.5 shrink-0 max-w-[140px] xs:max-w-[190px] sm:max-w-none"
            >
              <Building2 size={13} className="text-[#F58220] shrink-0" />
              <span className="truncate">{selectedOutletName}</span>
              <ChevronDown size={12} className="text-slate-400 shrink-0" />
            </button>

            {outletDropdownOpen && (
              <div className="absolute right-0 sm:left-0 sm:right-auto z-50 mt-1.5 w-56 xs:w-60 sm:w-64 max-w-[calc(100vw-2rem)] bg-white dark:bg-[#12141c] border border-slate-200 dark:border-white/10 rounded-2xl shadow-xl overflow-hidden p-1.5 animate-in zoom-in-95 duration-150">
                <div className="p-1 border-b border-slate-100 dark:border-white/5">
                  <input aria-label="Search outlet"
                    type="text"
                    placeholder="Search outlet..."
                    value={outletSearch}
                    onChange={(e) => setOutletSearch(e.target.value)}
                    className="w-full px-3 py-2 sm:py-1.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg text-xs outline-none focus:border-[#F58220] text-slate-900 dark:text-white placeholder:text-slate-400"
                  />
                  {outletSearch && (
                    <X
                      size={14}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
                      onClick={() => setOutletSearch("")}
                    />
                  )}
                </div>

                <div className="max-h-56 overflow-y-auto custom-scrollbar p-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOutletId("all");
                      setSelectedOutletName("All Outlets (HQ)");
                      setOutletDropdownOpen(false);
                      toast.success("Scope: All Outlets");
                    }}
                    className={clsx(
                      "w-full text-left px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center min-h-[34px] truncate",
                      selectedOutletId === "all"
                        ? "bg-[#F58220] text-white font-bold"
                        : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
                    )}
                  >
                    <span className="truncate">All Outlets (HQ)</span>
                  </button>

                  {filteredOutletList.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => {
                        setSelectedOutletId(o.id);
                        setSelectedOutletName(o.name);
                        setOutletDropdownOpen(false);
                        toast.success(`Scope: ${o.name}`);
                      }}
                      className={clsx(
                        "w-full text-left px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center min-h-[34px] truncate",
                        selectedOutletId === o.id
                          ? "bg-[#F58220] text-white font-bold"
                          : "text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
                      )}
                    >
                      <span className="truncate">{o.name}</span>
                    </button>
                  ))}
                  {filteredOutletList.length === 0 && (
                    <div className="py-3 text-center text-xs text-slate-400">
                      No matching outlets found
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Export Dropdown */}
          <div className="relative" ref={exportDropdownRef}>
            <button
              type="button"
              onClick={() => setExportDropdownOpen((o) => !o)}
              className="px-2.5 sm:px-3 py-1.5 bg-white dark:bg-[#12141c] border border-slate-200 dark:border-white/10 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 shadow-sm hover:border-[#F58220] transition-all flex items-center gap-1.5 shrink-0"
            >
              <span>Export</span>
              <ChevronDown size={12} className="text-slate-400" />
            </button>

            {exportDropdownOpen && (
              <div className="absolute left-0 z-50 mt-1.5 w-48 max-w-[calc(100vw-2rem)] bg-white dark:bg-[#12141c] border border-slate-200 dark:border-white/10 rounded-2xl shadow-xl overflow-hidden p-1.5 animate-in zoom-in-95 duration-150">
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="w-full flex items-center gap-2.5 text-left px-3 py-2.5 sm:py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors min-h-[38px]"
                >
                  <FileSpreadsheet size={15} className="text-emerald-600 shrink-0" />
                  <span className="truncate">Export as Excel</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPDF}
                  className="w-full flex items-center gap-2.5 text-left px-3 py-2.5 sm:py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors min-h-[38px]"
                >
                  <FileText size={15} className="text-rose-600 shrink-0" />
                  <span className="truncate">Export as PDF</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Controls: Period Filter + Action Buttons */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-2 w-full lg:w-auto">
          {/* Segmented Period Filter */}
          <PremiumFilter
            options={[
              { label: "Today", value: "today" },
              { label: "Week", value: "week" },
              { label: "Month", value: "month" },
              { label: "Custom", value: "custom" },
            ]}
            active={period}
            onChange={handlePeriodChange}
          />

          {/* Primary & Secondary Action Buttons */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Link
              href="/purchases/new"
              className="flex-1 sm:flex-initial px-3 sm:px-3.5 py-1.5 bg-[#F58220] hover:bg-[#e0751a] text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1.5 whitespace-nowrap text-center"
            >
              <Plus size={14} strokeWidth={2.5} className="shrink-0" />
              <span>Purchase Order</span>
            </Link>

            <Link
              href="/sales/invoices/new"
              className="flex items-center justify-center gap-1.5 bg-[#f58220] hover:bg-[#e8740e] text-white text-xs font-semibold px-3 sm:px-3.5 py-1.5 rounded-xl shadow-sm transition-all whitespace-nowrap active:scale-95 shrink-0"
            >
              <Plus size={14} strokeWidth={2.5} className="shrink-0" />
              <span>New Invoice</span>
            </Link>

          </div>
        </div>
      </div>

      <FranchiseWaitingCard />

      {/* ── 2. EXECUTIVE CORE KPIs (3 CARDS) ── */}
      <div className="space-y-2">
        <h2 className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
          EXECUTIVE OVERVIEW
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {generalKPIs.map((kpi, i) => (
            <KPICard
              key={i}
              {...kpi}
              colorClass={i === 0 ? "orange" : i === 1 ? "emerald" : i === 2 ? "blue" : "purple"}
            />
          ))}
        </div>
      </div>

      {/* ── 3. FINANCIAL & PRODUCTION METRICS (4 CARDS) ── */}
      <div className="space-y-2">
        <h2 className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
          FINANCIAL & OPERATIONAL HEALTH
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {secondaryKPIs.map((kpi, i) => (
            <KPICard
              key={i}
              {...kpi}
              colorClass={i === 0 ? "blue" : i === 1 ? "amber" : i === 2 ? "rose" : "indigo"}
            />
          ))}
        </div>
      </div>

      {/* ── 4. BUSINESS PERFORMANCE ANALYTICS ── */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,1fr)] gap-4">
        <BusinessPerformanceChart
          data={chartData}
          title="Business Performance Analytics"
          period={period}
          setPeriod={setPeriod}
        />
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#12141c]">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Transaction Distribution</h3>
          <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row xl:flex-col 2xl:flex-row">
            <div className="relative h-44 w-44 shrink-0 rounded-full" style={{ background: distributionGradient }}>
              <div className="absolute inset-7 flex flex-col items-center justify-center rounded-full bg-white text-center dark:bg-[#12141c]">
                <strong className="text-lg text-slate-950 dark:text-white">{formatCurrency(distributionTotal)}</strong>
                <span className="text-xs font-semibold text-slate-500">Total Value</span>
              </div>
            </div>
            <div className="w-full space-y-1">
              {distributionValues.map((item) => (
                <div key={item.label} className="flex items-center justify-between rounded-xl px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-white/5">
                  <span className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200"><i className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />{item.label}</span>
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">{distributionTotal > 0 ? Math.round((item.value / distributionTotal) * 100) : 0}%</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* ── 5. REPORT & LEDGER LINKS ── */}
      <div className="space-y-3">
        <h2 className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
          Reports & Transaction Ledgers
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-3">
          {ledgerLinks.map(({ label, href, icon: LedgerIcon, tone }) => (
            <Link key={href + label} href={href} className="group flex min-h-[72px] items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#F58220]/40 hover:shadow-md dark:border-white/10 dark:bg-[#12141c]">
              <span className={clsx("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", tone)}><LedgerIcon size={18} /></span>
              <span className="min-w-0 flex-1 text-xs font-bold leading-4 text-slate-800 dark:text-slate-100">{label}</span>
              <ArrowRight size={14} className="shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#F58220]" />
            </Link>
          ))}
        </div>
      </div>



      {/* ── 7. DATE RANGE MODAL ── */}
      <DateRangePickerModal
        isOpen={isDatePickerOpen}
        onClose={() => setIsDatePickerOpen(false)}
        startDate={customStartDate}
        endDate={customEndDate}
        onApply={handleApplyCustomDates}
      />

    </div>
  );
}
