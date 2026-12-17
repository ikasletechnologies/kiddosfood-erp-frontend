"use client";

import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Search,
  ChevronDown,
  Printer,
  FileSpreadsheet,
  RefreshCw,
  Receipt,
  AlertTriangle,
  X,
  Plus,
  User
} from "lucide-react";
import { clsx } from "clsx";
import { exportReportToExcel } from "@/lib/excelExport";
import toast from "react-hot-toast";
import { formatERPNumber, formatDate } from "@/lib/utils";
import { reportsApi, accountingApi } from "@/lib/api/accounting.api";
import {
  inventoryApi,
  productsFullApi,
  productionApi,
  wasteApi,
  recipesApi,
  cartonApi,
} from "@/lib/api/inventory.api";

// ─── Child Report Components ──────────────────────────────────────────────────
import CentralProfitLossReport from "./components/ProfitLossReport";
import CentralBillWiseProfitReport from "./components/BillWiseProfitReport";
import CentralCashFlowReport from "./components/CashFlowReport";
import CentralTrialBalanceReport from "./components/TrialBalanceReport";
import CentralBalanceSheetReport from "./components/BalanceSheetReport";
import CentralAllPartiesReport from "./components/AllPartiesReport";
import CentralPartyReportByItem from "./components/PartyReportByItem";
import CentralSalePurchaseByParty from "./components/SalePurchaseByParty";
import CentralSalePurchaseByPartyGroup from "./components/SalePurchaseByPartyGroup";
import CentralLoanStatementReport from "./components/LoanStatementReport";
import CentralSaleOrdersReport from "./components/SaleOrdersReport";
import CentralSaleOrderItemReport from "./components/SaleOrderItemReport";
import CentralExpenseReport from "./components/ExpenseReport";
import CentralExpenseCategoryReport from "./components/ExpenseCategoryReport";
import CentralExpenseItemReport from "./components/ExpenseItemReport";
import CentralGSTReport from "./components/GSTReport";
import CentralGSTRateReport from "./components/GSTRateReport";
import CentralTCSReceivableReport from "./components/TCSReceivableReport";
import CentralTDSReceivableReport from "./components/TDSReceivableReport";
import CentralTDSPayableReport from "./components/TDSPayableReport";
import CentralForm27eqReport from "./components/Form27eqReport";
import CentralStockSummaryReport from "./components/StockSummaryReport";
import CentralItemReportByParty from "./components/ItemReportByParty";
import CentralItemWiseProfitLossReport from "./components/ItemWiseProfitLossReport";
import CentralItemCategoryWiseProfitLossReport from "./components/ItemCategoryWiseProfitLossReport";
import CentralBankStatementReport from "./components/BankStatementReport";
import CentralDiscountReport from "./components/DiscountReport";
import { lowStockReportRows, lowStockReportCounts } from '@/lib/low-stock-report';
import { useLowStockReportRefresh } from '@/lib/use-low-stock-report-refresh';
import CentralStockDetailReport from "./components/StockDetailReport";
import CentralItemDetailReport from "./components/ItemDetailReport";
import CentralSalePurchaseByCategoryReport from "./components/SalePurchaseByCategoryReport";
import CentralStockSummaryByCategoryReport from "./components/StockSummaryByCategoryReport";
import CentralItemWiseDiscountReport from "./components/ItemWiseDiscountReport";
import PartyStatementReport from "@/components/reports/PartyStatementReport";
import { searchParam } from "@/lib/search";
import BranchScope from "@/components/branch/BranchScope";
import { useAuth } from "@/context/AuthContext";
// GSTR-1/2/3B/9, HSN Summary and SAC now live as dedicated pages under
// /reports/gst/* — see src/app/reports/gst/*/page.tsx.

// ─── Interfaces ───────────────────────────────────────────────────────────────

interface ChildReportDef {
  id: string;
  label: string;
  category?: string;
  description?: string;
}

interface ParentReportDef {
  id: string;
  label: string;
  description: string;
  subcategories?: string[];
  children: ChildReportDef[];
}

interface ReportMeta {
  title: string;
  subtitle?: string;
  kpiLabel: string;
  tableTitle: string;
  columns: { key: string; label: string }[];
}

interface ReportData {
  error?: boolean;
  errorMessage?: string;
  statusCode?: number;
  needsParty?: boolean;
  kpiValue: string;
  kpiSubText: string;
  kpiTrend?: string;
  rows: Record<string, any>[];
  pagination?: {
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
  };
  revenue?: number;
  cogs?: number;
  purchase?: number;
  tax?: number;
  taxPayable?: number;
  taxReceivable?: number;
  grossProfit?: number;
  expenses?: number;
  netProfit?: number;
  totalSales?: number;
  totalProfit?: number;
  cashIn?: number;
  cashOut?: number;
  totalDebit?: number;
  totalCredit?: number;
  openingBalance?: number;
  closingBalance?: number;
  totalAmount?: number;
  receivableAmount?: number;
  balanceAmount?: number;
  taxableSales?: number;
  taxablePurchases?: number;
  salesGst?: number;
  purchaseGst?: number;
  tdsTotal?: number;
  transactionCount?: number;
  totalSaleQty?: number;
  totalSaleAmt?: number;
  totalPurchaseQty?: number;
  totalPurchaseAmt?: number;
}

const HQ_ONLY_REPORTS = new Set([
  "Batch Manufacturing History",
  "Production Planning",
  "Material Consumption Report",
  "QC & Inspection Report",
  "Wastage & Scrap Report",
  "Formulation & Recipe Costing",
  "Packaging & Cartons",
  "Packaging",
  "Raw Material Ledger",
]);

// ─── Parent Definitions ───────────────────────────────────────────────────────

const PARENT_REPORTS: ParentReportDef[] = [
  {
    id: "financial",
    label: "Financial",
    description: "Profit & Loss, Balance Sheet, GST returns, taxes and expenses.",
    subcategories: [
      "Statements & P&L",
      "Taxes & Compliance",
      "Expenses & Orders",
      "Banking & Loans",
    ],
    children: [
      // Statements & P&L
      { id: "Profit And Loss", label: "Profit And Loss", category: "Statements & P&L", description: "Net Profit / Loss financial statement." },
      { id: "Balance Sheet", label: "Balance Sheet", category: "Statements & P&L", description: "Assets, Liabilities and Equity balance." },
      { id: "Cash flow", label: "Cash Flow", category: "Statements & P&L", description: "Operating cash inflows and outflows." },
      { id: "Trial Balance Report", label: "Trial Balance Report", category: "Statements & P&L", description: "Debit and Credit account balances." },
      { id: "Bill Wise Profit", label: "Bill Wise Profit", category: "Statements & P&L", description: "Profit margin achieved per invoice." },
      { id: "Day book", label: "Day Book", category: "Statements & P&L", description: "Daily financial transaction entries." },
      { id: "Sale", label: "Sale Invoices", category: "Statements & P&L", description: "Sales invoice records and dues." },
      { id: "Purchase", label: "Purchase Orders", category: "Statements & P&L", description: "Vendor purchase orders and billed values." },
      { id: "All Transactions", label: "Payment Register", category: "Statements & P&L", description: "Cash, Bank & UPI payment vouchers and receipts." },

      // Taxes & Compliance
      { id: "GST Report", label: "GST Report", category: "Taxes & Compliance", description: "GST collected and paid summary." },
      { id: "GST Rate Report", label: "GST Rate Report", category: "Taxes & Compliance", description: "Rate-wise GST tax collection." },
      { id: "Form No. 27EQ", label: "Form No. 27EQ", category: "Taxes & Compliance", description: "Quarterly TCS collected return." },
      { id: "TCS Receivable", label: "TCS Receivable", category: "Taxes & Compliance", description: "TCS receivable statement." },
      { id: "TDS Payable", label: "TDS Payable", category: "Taxes & Compliance", description: "TDS payable to authorities." },
      { id: "TDS Receivable", label: "TDS Receivable", category: "Taxes & Compliance", description: "TDS withheld by clients." },

      // Expenses & Orders
      { id: "Expense", label: "Expense Report", category: "Expenses & Orders", description: "Operational expenditures." },
      { id: "Expense Category Report", label: "Expense Category Report", category: "Expenses & Orders", description: "Category-wise expense breakdown." },
      { id: "Expense Item Report", label: "Expense Item Report", category: "Expenses & Orders", description: "Itemized expense details." },
      { id: "Sale Orders", label: "Sale Orders", category: "Expenses & Orders", description: "Booked sales order fulfillment." },
      { id: "Sale Order Item", label: "Sale Order Item", category: "Expenses & Orders", description: "Item-wise ordered quantities." },

      // Banking & Loans
      { id: "Bank Statement", label: "Bank Statement", category: "Banking & Loans", description: "Bank transactions and balance." },
      { id: "Loan Statement", label: "Loan Statement", category: "Banking & Loans", description: "Loan accounts, EMI and interest." },
    ],
  },
  {
    id: "franchise",
    label: "Franchise",
    description: "Branch dues & balances, party statements and party-wise P&L.",
    children: [
      { id: "Franchise Dues & Balances", label: "Franchise Outstanding", description: "Branch dues and outstanding limits." },
      { id: "Party Statement", label: "Party Statement", description: "Party ledger statement." },
      { id: "Party wise Profit & Loss", label: "Party wise Profit & Loss", description: "Profitability per party relationship." },
      { id: "All parties", label: "All Parties", description: "Party directory with live balances." },
      { id: "Party Report By Item", label: "Party Report By Item", description: "Item-wise sales per party." },
      { id: "Sale Purchase By Party", label: "Sale Purchase By Party", description: "Sales vs. purchases comparison." },
      { id: "Sale Purchase By Party Group", label: "Sale Purchase By Party Group", description: "Transactions grouped by customer tier." },
    ],
  },
  {
    id: "inventory",
    label: "Inventory",
    description: "Stock summary, low stock alerts, stock detail and item valuation.",
    children: [
      { id: "Stock summary", label: "Stock Summary", description: "Current inventory valuation, quantities and stock status." },
      { id: "Item Report By Party", label: "Item Report By Party", description: "Item-wise sales per party." },
      { id: "Item Wise Profit And Loss", label: "Item Wise Profit & Loss", description: "Profitability per item." },
      { id: "Item Category Wise Profit And Loss", label: "Item Category Wise Profit & Loss", description: "Profitability by item category." },
      { id: "Low Stock Summary", label: "Low Stock Summary", description: "Items below minimum safety threshold." },
      { id: "Stock Detail", label: "Stock Detail", description: "Stock movement ledger." },
      { id: "Item Detail", label: "Item Detail", description: "Item master catalog details." },
      { id: "Sale/ Purchase Report By Item Category", label: "Sale/ Purchase Report By Item Category", description: "Sales vs. purchases by category." },
      { id: "Stock Summary Report By Item Category", label: "Stock Summary Report By Item Category", description: "Stock summary grouped by category." },
      { id: "Item Wise Discount", label: "Item Wise Discount", description: "Discounts per item." },
    ],
  },
  {
    id: "production",
    label: "Production",
    description: "Batches, recipes, consumption, wastage and QA reports.",
    children: [
      { id: "Batch Manufacturing History", label: "Batch Manufacturing History", description: "Production batch logs." },
      { id: "Production Planning", label: "Production Planning", description: "Planned batches and schedule." },
      { id: "QC & Inspection Report", label: "QC & Inspection Report", description: "Quality control inspection logs." },
      { id: "Material Consumption Report", label: "Material Consumption Report", description: "Raw material consumption." },
      { id: "Wastage & Scrap Report", label: "Wastage & Scrap Report", description: "Scrap and loss logs." },
      { id: "Formulation & Recipe Costing", label: "Formulation & Recipe Costing", description: "Recipe costs." },
      { id: "Packaging & Cartons", label: "Packaging & Cartons", description: "Packaging logs." },
      { id: "Raw Material Ledger", label: "Raw Material Ledger", description: "Raw material stock ledger." },
      { id: "Stock Movement History", label: "Stock Movement History", description: "Stock movements." },
      { id: "Inward & GRN Movements", label: "Inward & GRN Movements", description: "Inward receipts." },
      { id: "Outward & Dispatch Movements", label: "Outward & Dispatch Movements", description: "Outward dispatches." },
      { id: "Stock Adjustments & Reconciliation", label: "Stock Adjustments & Reconciliation", description: "Reconciliation logs." },
      { id: "Finished Goods Stock", label: "Finished Goods Stock", description: "Finished goods inventory." },
    ],
  },
];

// ─── Subgroup Mapping (Matches navigation.ts REPORT_GROUPS) ───────────────────

const REPORT_SUBGROUP_NAMES: Record<string, string> = {
  // Transaction Reports
  "Sale": "Transaction Reports",
  "Purchase": "Transaction Reports",
  "Day book": "Transaction Reports",
  "All Transactions": "Transaction Reports",
  "Payment Register": "Transaction Reports",
  "Profit And Loss": "Transaction Reports",
  "Bill Wise Profit": "Transaction Reports",
  "Cash flow": "Transaction Reports",
  "Trial Balance Report": "Transaction Reports",
  "Balance Sheet": "Transaction Reports",

  // Party Reports
  "Party Statement": "Party Reports",
  "Party wise Profit & Loss": "Party Reports",
  "All parties": "Party Reports",
  "Party Report By Item": "Party Reports",
  "Sale Purchase By Party": "Party Reports",
  "Sale Purchase By Party Group": "Party Reports",

  // Item / Stock Reports
  "Stock summary": "Item / Stock Reports",
  "Item Report By Party": "Item / Stock Reports",
  "Item Wise Profit And Loss": "Item / Stock Reports",
  "Item Category Wise Profit And Loss": "Item / Stock Reports",
  "Low Stock Summary": "Item / Stock Reports",
  "Stock Detail": "Item / Stock Reports",
  "Item Detail": "Item / Stock Reports",
  "Sale/ Purchase Report By Item Category": "Item / Stock Reports",
  "Stock Summary Report By Item Category": "Item / Stock Reports",
  "Item Wise Discount": "Item / Stock Reports",

  // Business Status
  "Bank Statement": "Business Status",

  // Tax / GST Reports
  "GST Report": "Tax / GST Reports",
  "GST Rate Report": "Tax / GST Reports",
  "Form No. 27EQ": "Tax / GST Reports",
  "TCS Receivable": "Tax / GST Reports",
  "TDS Payable": "Tax / GST Reports",
  "TDS Receivable": "Tax / GST Reports",

  // Expense Reports
  "Expense": "Expense Reports",
  "Expense Category Report": "Expense Reports",
  "Expense Item Report": "Expense Reports",

  // Sales Order Reports
  "Sale Orders": "Sales Order Reports",
  "Sale Order Item": "Sales Order Reports",

  // Franchise Reports
  "Franchise Performance Summary": "Franchise Reports",
  "Franchise Dues & Balances": "Franchise Reports",

  // Loan Account Reports
  "Loan Statement": "Loan Account Reports",

  // Production Reports
  "Batch Manufacturing History": "Production Reports",
  "Production Planning": "Production Reports",
  "QC & Inspection Report": "Production Reports",
  "Material Consumption Report": "Production Reports",
  "Wastage & Scrap Report": "Production Reports",
  "Formulation & Recipe Costing": "Production Reports",
  "Packaging & Cartons": "Production Reports",
  "Packaging": "Production Reports",
  "Raw Material Ledger": "Production Reports",
  "Stock Movement History": "Production Reports",
  "Inward & GRN Movements": "Production Reports",
  "Outward & Dispatch Movements": "Production Reports",
  "Stock Adjustments & Reconciliation": "Production Reports",
  "Finished Goods Stock": "Production Reports",
};

// ─── Static Report Metadata ───────────────────────────────────────────────────

const REPORT_METADATA: Record<string, ReportMeta> = {
  "Batch Manufacturing History": {
    title: "Batch Manufacturing History",
    kpiLabel: "Total Batches",
    tableTitle: "Production Batches",
    columns: [
      { key: "batchNumber", label: "Batch No" },
      { key: "productName", label: "Product / Recipe" },
      { key: "targetYield", label: "Target Yield" },
      { key: "actualYield", label: "Actual Yield" },
      { key: "status", label: "Status" },
      { key: "stage", label: "Stage" },
      { key: "date", label: "Date" },
    ],
  },
  "Production Planning": {
    title: "Production Planning Summary",
    kpiLabel: "Planned Batches",
    tableTitle: "Production Plan Queue",
    columns: [
      { key: "planNo", label: "Plan No" },
      { key: "product", label: "Product" },
      { key: "quantity", label: "Target Quantity" },
      { key: "startDate", label: "Scheduled Start" },
      { key: "status", label: "Status" },
      { key: "priority", label: "Priority" },
    ],
  },
  "QC & Inspection Report": {
    title: "QC & Inspection Report",
    kpiLabel: "Inspections",
    tableTitle: "Inspection Records",
    columns: [
      { key: "batchNo", label: "Batch No" },
      { key: "product", label: "Product" },
      { key: "inspector", label: "Inspector" },
      { key: "result", label: "QC Result" },
      { key: "score", label: "Score" },
      { key: "date", label: "Inspection Date" },
    ],
  },
  "Material Consumption Report": {
    title: "Material Consumption Report",
    kpiLabel: "Total Materials",
    tableTitle: "Raw Material Consumption",
    columns: [
      { key: "materialName", label: "Raw Material" },
      { key: "sku", label: "SKU" },
      { key: "consumedQty", label: "Quantity Consumed" },
      { key: "unit", label: "Unit" },
      { key: "totalCost", label: "Estimated Cost" },
    ],
  },
  "Wastage & Scrap Report": {
    title: "Wastage & Scrap Report",
    kpiLabel: "Scrap Total",
    tableTitle: "Scrap & Wastage Entries",
    columns: [
      { key: "date", label: "Date" },
      { key: "item", label: "Item / Material" },
      { key: "quantity", label: "Scrap Qty" },
      { key: "reason", label: "Reason" },
      { key: "note", label: "Notes" },
    ],
  },
  "Formulation & Recipe Costing": {
    title: "Formulation & Recipe Costing",
    kpiLabel: "Active Recipes",
    tableTitle: "Recipe Master & Unit Costs",
    columns: [
      { key: "recipeName", label: "Recipe Name" },
      { key: "productName", label: "Product" },
      { key: "batchSize", label: "Batch Size" },
      { key: "ingredientsCount", label: "Ingredients" },
      { key: "costPerUnit", label: "Cost / Unit" },
    ],
  },
  "Packaging & Cartons": {
    title: "Packaging & Cartons Report",
    kpiLabel: "Cartons Packaged",
    tableTitle: "Packaged Cartons Log",
    columns: [
      { key: "cartonNo", label: "Carton No" },
      { key: "batchNo", label: "Batch No" },
      { key: "size", label: "Carton Size" },
      { key: "units", label: "Units / Carton" },
      { key: "date", label: "Packaged Date" },
    ],
  },
  "Raw Material Ledger": {
    title: "Raw Material Stock Ledger",
    kpiLabel: "Ledger Entries",
    tableTitle: "Raw Material Ledger Entries",
    columns: [
      { key: "date", label: "Date" },
      { key: "itemName", label: "Item Name" },
      { key: "sku", label: "SKU" },
      { key: "transactionType", label: "Transaction Type" },
      { key: "inwardQty", label: "Inward (+)" },
      { key: "outwardQty", label: "Outward (-)" },
      { key: "runningBalance", label: "Balance" },
      { key: "unit", label: "Unit" },
      { key: "actor", label: "Actor" },
    ],
  },
  "Stock Movement History": {
    title: "Stock Movement History",
    kpiLabel: "Total Movements",
    tableTitle: "Movement Audit Records",
    columns: [
      { key: "date", label: "Date" },
      { key: "itemName", label: "Item Name" },
      { key: "type", label: "Type" },
      { key: "reference", label: "Reference" },
      { key: "quantityIn", label: "Qty In" },
      { key: "quantityOut", label: "Qty Out" },
      { key: "balance", label: "Balance" },
    ],
  },
  "Inward & GRN Movements": {
    title: "Inward & GRN Movements",
    kpiLabel: "Total Receipts",
    tableTitle: "Inward Receipts (PO & GRN)",
    columns: [
      { key: "date", label: "Date" },
      { key: "itemName", label: "Item Name" },
      { key: "reference", label: "PO / GRN No" },
      { key: "quantityIn", label: "Quantity In" },
      { key: "balance", label: "Stock After" },
    ],
  },
  "Outward & Dispatch Movements": {
    title: "Outward & Dispatch Movements",
    kpiLabel: "Total Dispatches",
    tableTitle: "Stock Issued & Dispatched",
    columns: [
      { key: "date", label: "Date" },
      { key: "itemName", label: "Item Name" },
      { key: "reference", label: "Order / Issue No" },
      { key: "quantityOut", label: "Quantity Out" },
      { key: "balance", label: "Stock After" },
    ],
  },
  "Stock Adjustments & Reconciliation": {
    title: "Stock Adjustments & Reconciliation",
    kpiLabel: "Adjustments",
    tableTitle: "Stock Adjustments Log",
    columns: [
      { key: "date", label: "Date" },
      { key: "itemName", label: "Item Name" },
      { key: "type", label: "Reason" },
      { key: "quantityIn", label: "Adjustment" },
      { key: "balance", label: "Reconciled Balance" },
    ],
  },
  "Finished Goods Stock": {
    title: "Finished Goods Stock",
    kpiLabel: "Finished Goods Value",
    tableTitle: "Finished Goods Inventory",
    columns: [
      { key: "itemName", label: "Item Name" },
      { key: "category", label: "Category" },
      { key: "inStock", label: "In Stock" },
      { key: "minStock", label: "Reorder Point" },
      { key: "rate", label: "Unit Rate" },
      { key: "value", label: "Valuation" },
    ],
  },
  "Franchise Dues & Balances": {
    title: "Franchise Dues & Balances",
    kpiLabel: "Total Outstanding Dues",
    tableTitle: "Franchise Dues & Balances",
    columns: [
      { key: "name", label: "Franchise Name" },
      { key: "owner", label: "Owner / Contact" },
      { key: "contact", label: "Phone" },
      { key: "creditLimit", label: "Credit Limit" },
      { key: "walletBalance", label: "Wallet Balance" },
      { key: "dueBalance", label: "Outstanding Dues" },
      { key: "status", label: "Status" },
    ],
  },
  "Franchise Outstanding": {
    title: "Franchise Dues & Balances",
    kpiLabel: "Total Outstanding Dues",
    tableTitle: "Franchise Dues & Balances",
    columns: [
      { key: "name", label: "Franchise Name" },
      { key: "owner", label: "Owner / Contact" },
      { key: "contact", label: "Phone" },
      { key: "creditLimit", label: "Credit Limit" },
      { key: "walletBalance", label: "Wallet Balance" },
      { key: "dueBalance", label: "Outstanding Dues" },
      { key: "status", label: "Status" },
    ],
  },
  "Franchise Performance Summary": {
    title: "Franchise Performance Summary",
    kpiLabel: "Total Franchise Sales",
    tableTitle: "Franchise Performance Summary",
    columns: [
      { key: "name", label: "Franchise Name" },
      { key: "location", label: "Location" },
      { key: "totalSales", label: "Total Sales" },
      { key: "totalExpenses", label: "Total Expenses" },
      { key: "netPerformance", label: "Net Performance" },
      { key: "ordersCount", label: "Orders" },
      { key: "status", label: "Status" },
    ],
  },
  "Franchise Performance": {
    title: "Franchise Performance Summary",
    kpiLabel: "Total Franchise Sales",
    tableTitle: "Franchise Performance Summary",
    columns: [
      { key: "name", label: "Franchise Name" },
      { key: "location", label: "Location" },
      { key: "totalSales", label: "Total Sales" },
      { key: "totalExpenses", label: "Total Expenses" },
      { key: "netPerformance", label: "Net Performance" },
      { key: "ordersCount", label: "Orders" },
      { key: "status", label: "Status" },
    ],
  },
  Sale: {
    title: "Sale Invoices",
    kpiLabel: "Total Sales",
    tableTitle: "Sales Invoices",
    columns: [
      { key: "date", label: "Date" },
      { key: "invoiceNo", label: "Invoice No" },
      { key: "partyName", label: "Party Name" },
      { key: "transaction", label: "Transaction" },
      { key: "paymentType", label: "Payment Type" },
      { key: "amount", label: "Amount" },
      { key: "balance", label: "Balance" },
    ],
  },
  Purchase: {
    title: "Purchase Invoices",
    kpiLabel: "Total Purchases",
    tableTitle: "Purchase Invoices",
    columns: [
      { key: "date", label: "Date" },
      { key: "poNo", label: "PO No" },
      { key: "supplier", label: "Supplier" },
      { key: "status", label: "Status" },
      { key: "paymentType", label: "Payment Type" },
      { key: "amount", label: "Amount" },
      { key: "balance", label: "Balance" },
    ],
  },
  "Day book": {
    title: "Day Book Ledger",
    kpiLabel: "Daily Net Flow",
    tableTitle: "Daily Ledger Entries",
    columns: [
      { key: "time", label: "Date / Time" },
      { key: "particulars", label: "Particulars" },
      { key: "voucherType", label: "Voucher Type" },
      { key: "voucherNo", label: "Voucher No" },
      { key: "debit", label: "Debit (In)" },
      { key: "credit", label: "Credit (Out)" },
    ],
  },
  "All Transactions": {
    title: "Payment Register",
    kpiLabel: "Total Volume",
    tableTitle: "Payment Vouchers & Transactions",
    columns: [
      { key: "date", label: "Date" },
      { key: "refNo", label: "Ref No" },
      { key: "name", label: "Name" },
      { key: "particulars", label: "Particulars" },
      { key: "type", label: "Type" },
      { key: "totalAmount", label: "Total Amount" },
      { key: "receivableAmount", label: "Receivable Amount" },
      { key: "balanceAmount", label: "Balance Amount" },
      { key: "status", label: "Status" },
    ],
  },
  "Profit And Loss": {
    title: "Profit & Loss Statement",
    kpiLabel: "Net Profit / Loss",
    tableTitle: "Revenue & Expense Accounts",
    columns: [
      { key: "category", label: "Category" },
      { key: "accountName", label: "Account Name" },
      { key: "mtd", label: "Month to Date" },
      { key: "ytd", label: "Year to Date" },
    ],
  },
  "Bill Wise Profit": {
    title: "Bill Wise Profit Report",
    kpiLabel: "Total Profit",
    tableTitle: "Invoice Profit Details",
    columns: [
      { key: "date", label: "Date" },
      { key: "invoiceNo", label: "Invoice No" },
      { key: "partyName", label: "Party Name" },
      { key: "saleAmount", label: "Sale Amount" },
      { key: "costAmount", label: "Cost Amount" },
      { key: "profit", label: "Profit" },
      { key: "margin", label: "Margin %" },
    ],
  },
  "Cash flow": {
    title: "Cash Flow Statement",
    kpiLabel: "Net Cash Flow",
    tableTitle: "Cash Flow Entries",
    columns: [
      { key: "date", label: "Date" },
      { key: "description", label: "Description" },
      { key: "category", label: "Category" },
      { key: "inflow", label: "Inflow" },
      { key: "outflow", label: "Outflow" },
      { key: "balance", label: "Balance" },
    ],
  },
  "Trial Balance Report": {
    title: "Trial Balance Report",
    kpiLabel: "Balance Status",
    tableTitle: "Account Balances",
    columns: [
      { key: "accountCode", label: "Account Code" },
      { key: "accountName", label: "Account Name" },
      { key: "debit", label: "Debit" },
      { key: "credit", label: "Credit" },
    ],
  },
  "Balance Sheet": {
    title: "Balance Sheet",
    kpiLabel: "Total Assets",
    tableTitle: "Assets & Liabilities",
    columns: [
      { key: "category", label: "Category" },
      { key: "accountName", label: "Account Name" },
      { key: "amount", label: "Amount" },
      { key: "notes", label: "Notes" },
    ],
  },
  "Party Statement": {
    title: "Party Statement",
    kpiLabel: "Closing Balance",
    tableTitle: "Party Ledger",
    columns: [
      { key: "date", label: "Date" },
      { key: "particular", label: "Particulars" },
      { key: "voucherNo", label: "Voucher No" },
      { key: "debit", label: "Debit" },
      { key: "credit", label: "Credit" },
      { key: "balance", label: "Balance" },
    ],
  },
  "Party wise Profit & Loss": {
    title: "Party Wise Profit & Loss",
    kpiLabel: "Total Party Profit",
    tableTitle: "Party Profitability",
    columns: [
      { key: "partyName", label: "Party Name" },
      { key: "totalSales", label: "Total Sales" },
      { key: "totalCost", label: "Total Cost" },
      { key: "profit", label: "Profit" },
      { key: "margin", label: "Margin %" },
    ],
  },
  "All parties": {
    title: "All Parties",
    kpiLabel: "Total Parties",
    tableTitle: "Party Master List",
    columns: [
      { key: "name", label: "Name" },
      { key: "phone", label: "Phone" },
      { key: "gst", label: "GST No." },
      { key: "state", label: "State" },
      { key: "balance", label: "Balance" },
      { key: "creditLimit", label: "Credit Limit" },
    ],
  },
  "Party Report By Item": {
    title: "Party Report By Item",
    kpiLabel: "Items Sold",
    tableTitle: "Item-wise Party Transactions",
    columns: [
      { key: "partyName", label: "Party Name" },
      { key: "itemName", label: "Item Name" },
      { key: "quantity", label: "Quantity" },
      { key: "amount", label: "Amount" },
      { key: "date", label: "Date" },
    ],
  },
  "Sale Purchase By Party": {
    title: "Sale & Purchase By Party",
    kpiLabel: "Transactions",
    tableTitle: "Party Transactions Summary",
    columns: [
      { key: "partyName", label: "Party Name" },
      { key: "totalSale", label: "Total Sale" },
      { key: "totalPurchase", label: "Total Purchase" },
      { key: "net", label: "Net" },
    ],
  },
  "Sale Purchase By Party Group": {
    title: "Sale & Purchase By Party Group",
    kpiLabel: "Total Groups",
    tableTitle: "Party Group Summary",
    columns: [
      { key: "groupName", label: "Group Name" },
      { key: "totalSale", label: "Total Sale" },
      { key: "totalPurchase", label: "Total Purchase" },
      { key: "net", label: "Net" },
    ],
  },
  "Stock summary": {
    title: "Stock Summary",
    kpiLabel: "Total Stock Value",
    tableTitle: "Stock Summary",
    columns: [
      { key: "itemName", label: "Item Name" },
      { key: "salePrice", label: "Sale Price" },
      { key: "purchasePrice", label: "Purchase Price" },
      { key: "stockQty", label: "Stock Qty" },
      { key: "availableQty", label: "Available Qty" },
      { key: "qtyForSale", label: "Qty for Sale" },
      { key: "reservedQty", label: "Reserved Qty" },
      { key: "stockValue", label: "Stock Value" },
    ],
  },
  "Item Report By Party": {
    title: "Item Report By Party",
    kpiLabel: "Total Records",
    tableTitle: "Item Ledger Grouped By Party",
    columns: [
      { key: "partyName", label: "Party Name" },
      { key: "itemName", label: "Item Name" },
      { key: "saleQuantity", label: "Sale Quantity" },
      { key: "saleAmount", label: "Sale Amount" },
      { key: "purchaseQuantity", label: "Purchase Quantity" },
      { key: "purchaseAmount", label: "Purchase Amount" },
    ],
  },
  "Item Wise Profit And Loss": {
    title: "Item Wise Profit & Loss Details",
    kpiLabel: "Total Items",
    tableTitle: "Item Wise Profit & Loss Details",
    columns: [
      { key: "itemName", label: "Item Name" },
      { key: "sale", label: "Sale" },
      { key: "saleReturn", label: "Cr. Note / Sale Return" },
      { key: "purchase", label: "Purchase" },
      { key: "purchaseReturn", label: "Dr. Note / Purchase Return" },
      { key: "openingStock", label: "Opening Stock" },
      { key: "closingStock", label: "Closing Stock" },
      { key: "taxReceivable", label: "Tax Receivable" },
      { key: "taxPayable", label: "Tax Payable" },
      { key: "mfgCost", label: "Mfg. Cost" },
      { key: "consumptionCost", label: "Consumption Cost" },
      { key: "netProfitLoss", label: "Net Profit/Loss" },
    ],
  },
  "Item Category Wise Profit And Loss": {
    title: "Item Category Wise Profit & Loss",
    kpiLabel: "Category Profit",
    tableTitle: "Category Profitability",
    columns: [
      { key: "category", label: "Category" },
      { key: "items", label: "Items" },
      { key: "revenue", label: "Revenue" },
      { key: "cost", label: "Cost" },
      { key: "profit", label: "Profit" },
      { key: "margin", label: "Margin %" },
    ],
  },
  "Low Stock Summary": {
    title: "Low Stock Summary",
    kpiLabel: "Low Stock Items",
    tableTitle: "Low Stock Items",
    columns: [
      { key: "itemName", label: "Item Name" },
      { key: "category", label: "Category" },
      { key: "unit", label: "Unit" },
      { key: "currentStock", label: "Current Stock" },
      { key: "minStock", label: "Minimum Stock" },
      { key: "shortfall", label: "Shortfall" },
      { key: "status", label: "Status" },
    ],
  },
  "Stock Detail": {
    title: "Stock Detail",
    kpiLabel: "Movements",
    tableTitle: "Stock Movement History",
    columns: [
      { key: "date", label: "Date" },
      { key: "itemName", label: "Item Name" },
      { key: "type", label: "Type" },
      { key: "quantityIn", label: "Qty In" },
      { key: "quantityOut", label: "Qty Out" },
      { key: "balance", label: "Balance" },
    ],
  },
  "Item Detail": {
    title: "Item Detail",
    kpiLabel: "Total Items",
    tableTitle: "Item Master List",
    columns: [
      { key: "name", label: "Item Name" },
      { key: "sku", label: "SKU" },
      { key: "hsn", label: "HSN Code" },
      { key: "unit", label: "Unit" },
      { key: "saleRate", label: "Sale Rate" },
      { key: "purchaseRate", label: "Purchase Rate" },
      { key: "tax", label: "Tax %" },
    ],
  },
  "Sale/ Purchase Report By Item Category": {
    title: "Sale/Purchase by Item Category",
    kpiLabel: "Total Volume",
    tableTitle: "Category-wise Sale/Purchase",
    columns: [
      { key: "category", label: "Category" },
      { key: "saleQty", label: "Sale Qty" },
      { key: "saleAmount", label: "Sale Amount" },
      { key: "purchaseQty", label: "Purchase Qty" },
      { key: "purchaseAmount", label: "Purchase Amount" },
    ],
  },
  "Stock Summary Report By Item Category": {
    title: "Stock Summary By Category",
    kpiLabel: "Category Valuation",
    tableTitle: "Category Stock",
    columns: [
      { key: "category", label: "Category" },
      { key: "totalItems", label: "Total Items" },
      { key: "totalQuantity", label: "Total Quantity" },
      { key: "totalValue", label: "Total Value" },
    ],
  },
  "Item Wise Discount": {
    title: "Item Wise Discount",
    kpiLabel: "Total Discount",
    tableTitle: "Item Discount Details",
    columns: [
      { key: "itemName", label: "Item Name" },
      { key: "totalSales", label: "Total Sales" },
      { key: "discountAmount", label: "Discount Amount" },
      { key: "discountPct", label: "Discount %" },
      { key: "netAmount", label: "Net Amount" },
    ],
  },
  "Bank Statement": {
    title: "Bank Statement",
    kpiLabel: "Closing Balance",
    tableTitle: "Bank Transactions",
    columns: [
      { key: "date", label: "Date" },
      { key: "description", label: "Description" },
      { key: "reference", label: "Reference" },
      { key: "debit", label: "Debit" },
      { key: "credit", label: "Credit" },
      { key: "balance", label: "Balance" },
    ],
  },
  "Discount Report": {
    title: "Discount Report",
    kpiLabel: "Total Discounts",
    tableTitle: "Discount Transactions",
    columns: [
      { key: "date", label: "Date" },
      { key: "invoiceNo", label: "Invoice No" },
      { key: "partyName", label: "Party" },
      { key: "grossAmount", label: "Gross Amount" },
      { key: "discountAmount", label: "Discount" },
      { key: "netAmount", label: "Net Amount" },
    ],
  },
  "GST Report": {
    title: "GST Report",
    subtitle: "Party-wise summary of sales GST and purchase / expense GST",
    kpiLabel: "Total Sale Tax",
    tableTitle: "Party-wise GST Tax Summary",
    columns: [
      { key: "partyName", label: "Party Name" },
      { key: "saleTax", label: "Sale Tax" },
      { key: "purchaseTax", label: "Purchase / Expense Tax" },
    ],
  },
  "GST Rate Report": {
    title: "GST Rate Report",
    subtitle: "Rate-wise summary of taxable sales, purchases and GST",
    kpiLabel: "Tax Collected",
    tableTitle: "Rate-wise GST Summary",
    columns: [
      { key: "taxName", label: "GST Rate" },
      { key: "taxPercent", label: "Tax %" },
      { key: "taxableSaleAmount", label: "Taxable Sales" },
      { key: "taxIn", label: "Sales GST" },
      { key: "taxablePurchaseAmount", label: "Taxable Purchases" },
      { key: "taxOut", label: "Purchase GST" },
    ],
  },
  "Form No. 27EQ": {
    title: "Form No. 27EQ (TCS)",
    kpiLabel: "Total TCS",
    tableTitle: "TCS Collected Details",
    columns: [
      { key: "date", label: "Date" },
      { key: "partyName", label: "Party Name" },
      { key: "pan", label: "PAN" },
      { key: "amount", label: "Amount" },
      { key: "tcsRate", label: "TCS Rate" },
      { key: "tcsAmount", label: "TCS Amount" },
    ],
  },
  "TCS Receivable": {
    title: "TCS Receivable",
    kpiLabel: "TCS Receivable",
    tableTitle: "TCS Receivable Details",
    columns: [
      { key: "date", label: "Date" },
      { key: "partyName", label: "Party Name" },
      { key: "amount", label: "Transaction Amount" },
      { key: "tcsRate", label: "TCS Rate" },
      { key: "tcsAmount", label: "TCS Amount" },
      { key: "status", label: "Status" },
    ],
  },
  "TDS Payable": {
    title: "TDS Payable",
    subtitle: "TDS deducted on applicable vendor and expense transactions",
    kpiLabel: "Total TDS Payable",
    tableTitle: "TDS Payable Details",
    columns: [
      { key: "date", label: "Date" },
      { key: "partyName", label: "Deductee" },
      { key: "documentNo", label: "Document No" },
      { key: "section", label: "Section" },
      { key: "tdsBase", label: "TDS Base" },
      { key: "tdsRate", label: "TDS Rate" },
      { key: "tdsAmount", label: "TDS Amount" },
      { key: "netPayment", label: "Net Payment" },
      { key: "status", label: "Status" },
    ],
  },
  "TDS Receivable": {
    title: "TDS Receivable",
    subtitle: "TDS deducted by customers against amounts receivable by Kiddos",
    kpiLabel: "Total TDS Receivable",
    tableTitle: "TDS Receivable Details",
    columns: [
      { key: "date", label: "Date" },
      { key: "partyName", label: "Deductor" },
      { key: "documentNo", label: "Invoice / Reference" },
      { key: "section", label: "Section" },
      { key: "tdsBase", label: "TDS Base" },
      { key: "tdsRate", label: "TDS Rate" },
      { key: "tdsAmount", label: "TDS Amount" },
      { key: "netPayment", label: "Net Received" },
      { key: "status", label: "Status" },
    ],
  },
  Expense: {
    title: "Expense Report",
    kpiLabel: "Total Expenses",
    tableTitle: "Expense Transactions",
    columns: [
      { key: "date", label: "Date" },
      { key: "category", label: "Category" },
      { key: "description", label: "Description" },
      { key: "paymentMode", label: "Payment Mode" },
      { key: "amount", label: "Amount" },
      { key: "status", label: "Status" },
    ],
  },
  "Expense Category Report": {
    title: "Expense Category Report",
    kpiLabel: "Total Expenses",
    tableTitle: "Category-wise Expenses",
    columns: [
      { key: "category", label: "Category" },
      { key: "transactions", label: "Transactions" },
      { key: "amount", label: "Amount" },
      { key: "percentage", label: "% of Total" },
    ],
  },
  "Expense Item Report": {
    title: "Expense Item Report",
    kpiLabel: "Expense Items",
    tableTitle: "Expense Item Details",
    columns: [
      { key: "date", label: "Date" },
      { key: "category", label: "Category" },
      { key: "item", label: "Item" },
      { key: "quantity", label: "Quantity" },
      { key: "rate", label: "Rate" },
      { key: "amount", label: "Amount" },
    ],
  },
  "Sale Orders": {
    title: "Sale Orders Report",
    kpiLabel: "Sale Orders",
    tableTitle: "Sale Orders",
    columns: [
      { key: "date", label: "Date" },
      { key: "orderNo", label: "Order No" },
      { key: "customer", label: "Customer" },
      { key: "amount", label: "Amount" },
      { key: "status", label: "Status" },
    ],
  },
  "Sale Order Item": {
    title: "Sale Order Items",
    kpiLabel: "Items Ordered",
    tableTitle: "Sale Order Item Details",
    columns: [
      { key: "date", label: "Date" },
      { key: "orderNo", label: "Order No" },
      { key: "customer", label: "Customer" },
      { key: "item", label: "Item Name" },
      { key: "quantity", label: "Ordered Qty" },
      { key: "rate", label: "Rate" },
      { key: "amount", label: "Total Amount" },
    ],
  },
  "Loan Statement": {
    title: "Loan Statement",
    kpiLabel: "Outstanding Loan",
    tableTitle: "Loan Transactions",
    columns: [
      { key: "date", label: "Date" },
      { key: "description", label: "Description" },
      { key: "emi", label: "EMI Amount" },
      { key: "principal", label: "Principal" },
      { key: "interest", label: "Interest" },
      { key: "balance", label: "Outstanding" },
    ],
  },
};

const DEFAULT_META: ReportMeta = {
  title: "Report",
  kpiLabel: "Total",
  tableTitle: "Details",
  columns: [
    { key: "date", label: "Date" },
    { key: "description", label: "Description" },
    { key: "amount", label: "Amount" },
    { key: "status", label: "Status" },
  ],
};

// ─── Date Utilities ───────────────────────────────────────────────────────────

function getDateRange(
  filter: string,
  customFrom?: string,
  customTo?: string
): { from: string; to: string } {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = iso(now);

  if (filter === "Custom" && customFrom && customTo)
    return { from: customFrom, to: customTo };
  if (filter === "Today") return { from: today, to: today };
  if (filter === "Yesterday") {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return { from: iso(y), to: iso(y) };
  }
  if (filter === "This Week") {
    const start = new Date(now);
    const day = start.getDay();
    const offset = day === 0 ? 6 : day - 1;
    start.setDate(start.getDate() - offset);
    return { from: iso(start), to: today };
  }
  if (filter === "Last 7 Days") {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { from: iso(start), to: today };
  }
  if (filter === "Last Month") {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: iso(start), to: iso(end) };
  }
  if (filter === "This Quarter") {
    const startMonth = Math.floor(now.getMonth() / 3) * 3;
    const start = new Date(now.getFullYear(), startMonth, 1);
    return { from: iso(start), to: today };
  }
  if (filter === "This Year") {
    return { from: `${now.getFullYear()}-01-01`, to: today };
  }
  // Default: This Month
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return { from: iso(start), to: today };
}

function formatCategory(cat: any): string {
  if (!cat) return "—";
  const name = typeof cat === "object" ? (cat.name || cat.label || "") : String(cat);
  if (!name || name === "null" || name === "undefined") return "—";
  const clean = name.trim().toUpperCase().replace(/[\s_-]+/g, "");
  if (clean === "FINISHEDGOOD" || clean === "FINISHEDGOODS") return "Finished Goods";
  if (clean === "RAWMATERIAL" || clean === "RAWMATERIALS") return "Raw Materials";
  if (clean === "SEMIFINISHED" || clean === "SEMIFINISHEDGOOD" || clean === "SEMIFINISHEDGOODS") return "Semi Finished";
  return name.toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase());
}

function fmtDisplayDate(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function fmtCurrency(val: any, opts?: { decimals?: number }): string {
  const num = Number(val) || 0;
  const decimals = opts?.decimals;
  return `₹ ${num.toLocaleString(
    "en-IN",
    decimals != null
      ? { minimumFractionDigits: decimals, maximumFractionDigits: decimals }
      : { minimumFractionDigits: 0, maximumFractionDigits: 2 }
  )}`;
}

function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const escapeCsv = (value: string | number | null | undefined) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const csvContent = [headers.map(escapeCsv).join(","), ...rows.map((row) => row.map(escapeCsv).join(","))].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
}

function fmtDate(val: any): string {
  if (!val) return "—";
  try {
    return formatDate(val);
  } catch {
    return String(val);
  }
}

function toArr(data: any): any[] {
  if (Array.isArray(data)) return data;
  for (const key of [
    "data",
    "items",
    "invoices",
    "orders",
    "entries",
    "transactions",
    "expenses",
    "accounts",
    "results",
    "batches",
    "cartons",
  ]) {
    if (data?.[key] && Array.isArray(data[key])) return data[key];
  }
  return [];
}

// ─── Data Transforms ──────────────────────────────────────────────────────────

function transformSales(data: any): ReportData {
  const rows = toArr(data);
  const total = rows.reduce((s: number, r: any) => s + (Number(r.total) || Number(r.amount) || Number(r.grandTotal) || 0), 0);
  const received = rows.reduce((s: number, r: any) => s + (Number(r.paidAmount) || Number(r.paid) || 0), 0);
  return {
    kpiValue: fmtCurrency(total),
    kpiSubText: `Received: ${fmtCurrency(received)} • Balance: ${fmtCurrency(total - received)}`,
    rows: rows.map((r: any) => ({
      date: fmtDate(r.date || r.createdAt),
      invoiceNo: r.invoiceNumber || r.orderNumber || r.referenceNumber || r._id?.slice(-6) || "—",
      partyName: r.customer?.name || r.customerName || r.partyName || "—",
      transaction: r.type || r.orderType || "Sale",
      paymentType: r.paymentMode || r.paymentType || "—",
      amount: fmtCurrency(r.total || r.amount || r.grandTotal),
      balance: fmtCurrency(r.balance || r.due || r.pendingAmount || Math.max(0, (r.total || 0) - (r.paidAmount || 0))),
    })),
    pagination: data?.pagination,
  };
}

function transformPurchases(data: any): ReportData {
  const rows = toArr(data);
  const total = rows.reduce((s: number, r: any) => s + (Number(r.totalAmount) || Number(r.total) || 0), 0);
  const paid = rows.reduce((s: number, r: any) => s + (Number(r.advancePaid) || Number(r.paidAmount) || 0), 0);
  return {
    kpiValue: fmtCurrency(total),
    kpiSubText: `Paid: ${fmtCurrency(paid)} • Balance: ${fmtCurrency(total - paid)}`,
    rows: rows.map((r: any) => ({
      date: fmtDate(r.createdAt || r.date),
      poNo: r.poNumber || r.referenceNumber || r._id?.slice(-6) || "—",
      supplier: r.vendor?.name || r.vendorName || r.supplier?.name || "—",
      status: r.status || "—",
      paymentType: r.paymentMode || "—",
      amount: fmtCurrency(r.totalAmount || r.total),
      balance: fmtCurrency(Math.max(0, (Number(r.totalAmount || r.total) || 0) - (Number(r.advancePaid || r.paidAmount) || 0))),
    })),
    pagination: data?.pagination,
  };
}

function transformDayBook(data: any): ReportData {
  const entries = toArr(data);
  const hasBackendTotals = data && (data.openingBalance !== undefined || data.closingBalance !== undefined);
  const cashIn = hasBackendTotals
    ? Number(data.totalDebit) || 0
    : entries.filter((e: any) => e.type === "DEBIT" || e.side === "IN" || e.direction === "IN").reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
  const cashOut = hasBackendTotals
    ? Number(data.totalCredit) || 0
    : entries.filter((e: any) => e.type === "CREDIT" || e.side === "OUT" || e.direction === "OUT").reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
  const openingBalance = Number(data?.openingBalance) || 0;
  const closingBalance = hasBackendTotals ? Number(data.closingBalance) || 0 : openingBalance + cashIn - cashOut;
  return {
    kpiValue: fmtCurrency(cashIn - cashOut),
    kpiSubText: `Cash In: ${fmtCurrency(cashIn)} • Cash Out: ${fmtCurrency(cashOut)}`,
    rows: entries.map((e: any) => {
      const isIn = e.type === "DEBIT" || e.side === "IN" || e.direction === "IN";
      return {
        time: e.time ? `${fmtDate(e.createdAt)} ${e.time}` : fmtDate(e.createdAt),
        particulars: e.particulars || e.description || e.narration || "—",
        voucherType: e.voucherType || e.type || "—",
        voucherNo: e.voucherNo || e.referenceNumber || e._id?.slice(-6) || "—",
        debit: isIn ? fmtCurrency(e.amount) : "—",
        credit: !isIn ? fmtCurrency(e.amount) : "—",
      };
    }),
    totalDebit: cashIn,
    totalCredit: cashOut,
    openingBalance,
    closingBalance,
    pagination: data?.pagination,
  };
}

function transformTransactions(data: any): ReportData {
  const rows = toArr(data);
  const hasBackendTotals = data && (data.totalDebit !== undefined || data.totalCredit !== undefined);
  const totalDebit = hasBackendTotals
    ? Number(data.totalDebit) || 0
    : rows.filter((r: any) => r.accountingType === "DEBIT" || r.type === "DEBIT" || r.side === "IN" || r.flow === "IN").reduce((s: number, r: any) => s + (Number(r.amount || r.paidAmount) || 0), 0);
  const totalCredit = hasBackendTotals
    ? Number(data.totalCredit) || 0
    : rows.filter((r: any) => r.accountingType === "CREDIT" || r.type === "CREDIT" || r.side === "OUT" || r.flow === "OUT").reduce((s: number, r: any) => s + (Number(r.amount || r.paidAmount) || 0), 0);

  const totalAmount = Number(data?.totalAmount ?? rows.reduce((s: number, r: any) => s + (Number(r.totalAmount ?? r.orderTotal ?? r.paidAmount ?? r.amount) || 0), 0));
  const receivableAmount = Number(data?.receivableAmount ?? totalDebit);
  const balanceAmount = Number(data?.balanceAmount ?? Math.max(0, totalAmount - receivableAmount));

  return {
    kpiValue: `${data?.pagination?.totalCount ?? rows.length} Payments`,
    kpiSubText: `Debit: ${fmtCurrency(totalDebit)} • Credit: ${fmtCurrency(totalCredit)}`,
    totalAmount,
    receivableAmount,
    balanceAmount,
    totalDebit,
    totalCredit,
    rows: rows.map((r: any) => {
      // 1. Resolve real customer/party/person name (only if real name exists, else "—")
      const partyName =
        r.name ||
        r.partyName ||
        r.customerName ||
        r.customer?.name ||
        r.vendor?.name ||
        r.dealer?.name ||
        r.franchise?.name ||
        (r.entity && !r.entity.toLowerCase().includes("payment") && !r.entity.toLowerCase().includes("manual entry") ? r.entity : null) ||
        "—";

      // 2. Resolve payment note / voucher context / particulars
      const particulars =
        r.particulars ||
        r.description ||
        r.narration ||
        r.transactionRef ||
        r.note ||
        (r.sourceModule ? `${r.sourceModule} Payment` : "Payment Voucher");

      // 3. Resolve real payment mode (CASH, UPI, CARD, BANK_TRANSFER, CHEQUE, etc.)
      const paymentType =
        r.paymentMode ||
        r.method ||
        r.paymentType ||
        (r.type && r.type !== "DEBIT" && r.type !== "CREDIT" ? r.type : "—");

      // 4. Resolve payment reference number (e.g. PAY-2026-0011)
      const refNo =
        r.paymentNumber ||
        r.referenceNumber ||
        r.refNo ||
        r.transactionRef ||
        r.id?.slice(-6) ||
        "—";

      const rawTotalAmount = Number(r.totalAmount ?? r.orderTotal ?? r.paidAmount ?? r.amount ?? 0);
      const rawReceivableAmount = Number(r.receivableAmount ?? r.paidAmount ?? r.amount ?? 0);
      const rawBalanceAmount = Number(r.balanceAmount ?? Math.max(0, rawTotalAmount - rawReceivableAmount));

      return {
        date: fmtDate(r.date || r.createdAt),
        refNo,
        name: partyName,
        particulars,
        type: paymentType,
        totalAmount: fmtCurrency(rawTotalAmount),
        receivableAmount: fmtCurrency(rawReceivableAmount),
        balanceAmount: fmtCurrency(rawBalanceAmount),
        amount: fmtCurrency(rawReceivableAmount),
        status: r.status || "—",
        rawAmount: rawReceivableAmount,
        rawPaidAmount: rawReceivableAmount,
        rawTotalAmount,
        rawReceivableAmount,
        rawBalanceAmount,
      };
    }),
    pagination: data?.pagination,
  };
}

function transformProfitLoss(data: any): ReportData {
  const netProfit = Number(data?.netProfit || data?.profit || 0);
  const revenue = Number(data?.totalRevenue || data?.revenue || 0);
  const expenses = Number(data?.totalExpenses || data?.expenses || 0);
  const cogs = Number(data?.cogs || 0);
  const grossProfit = Number(data?.grossProfit || revenue - cogs);
  const purchase = Number(data?.purchase || 0);
  const taxPayable = Number(data?.taxPayable ?? data?.tax ?? 0);
  const taxReceivable = Number(data?.taxReceivable || 0);

  const rows = [
    { category: "Revenue", accountName: "Sales Revenue (Tax Exclusive)", mtd: fmtCurrency(revenue), ytd: "—" },
    { category: "COGS", accountName: "Cost of Goods Sold (COGS)", mtd: fmtCurrency(cogs), ytd: "—" },
    { category: "Gross Profit", accountName: "Gross Profit Margin", mtd: fmtCurrency(grossProfit), ytd: "—" },
    { category: "Expenses", accountName: "Operating Expenses", mtd: fmtCurrency(expenses), ytd: "—" },
    { category: "Net Profit", accountName: "Net Profit / Loss", mtd: fmtCurrency(netProfit), ytd: "—" },
    { category: "Taxes", accountName: "GST Output Tax Payable", mtd: fmtCurrency(taxPayable), ytd: "—" },
    { category: "Taxes", accountName: "GST Input Tax Credit / Receivable", mtd: fmtCurrency(taxReceivable), ytd: "—" },
  ];

  return {
    kpiValue: fmtCurrency(netProfit),
    kpiSubText: `Revenue: ${fmtCurrency(revenue)} • Expenses: ${fmtCurrency(expenses)}`,
    rows,
    revenue,
    cogs,
    purchase,
    tax: taxPayable,
    taxPayable,
    taxReceivable,
    grossProfit,
    expenses,
    netProfit,
  };
}

function transformBillWiseProfit(data: any): ReportData {
  const rows = toArr(data);
  const totalProfit = rows.reduce((s: number, r: any) => s + (Number(r.profit) || 0), 0);
  const totalSales = rows.reduce((s: number, r: any) => s + (Number(r.total) || Number(r.saleAmount) || 0), 0);
  return {
    kpiValue: fmtCurrency(totalProfit),
    kpiSubText: `Bills: ${rows.length} • Margin: ${totalSales > 0 ? ((totalProfit / totalSales) * 100).toFixed(1) + "%" : "—"}`,
    rows: rows.map((r: any) => ({
      date: fmtDate(r.date || r.createdAt),
      invoiceNo: r.invoiceNumber || r.billNo || r._id?.slice(-6) || "—",
      partyName: r.customer?.name || r.partyName || "—",
      saleAmount: fmtCurrency(r.total || r.saleAmount),
      costAmount: fmtCurrency(r.cost || r.costAmount),
      profit: fmtCurrency(r.profit),
      margin: r.margin ? `${Number(r.margin).toFixed(1)}%` : "—",
    })),
    totalSales,
    totalProfit,
  };
}

function transformCashFlow(data: any): ReportData {
  const accounts = Array.isArray(data?.accounts) ? data.accounts : (Array.isArray(data) ? data : []);
  const entries = Array.isArray(data?.entries) || Array.isArray(data?.transactions)
    ? (data.entries || data.transactions)
    : [];

  if (accounts.length > 0) {
    const totalLiquidity = Number(data?.totalLiquidity ?? accounts.reduce((s: number, a: any) => s + (Number(a.balance) || 0), 0));
    const cashBal = Number(data?.breakdown?.cash ?? accounts.filter((a: any) => a.type === "CASH").reduce((s: number, a: any) => s + (Number(a.balance) || 0), 0));
    const bankBal = Number(data?.breakdown?.bank ?? accounts.filter((a: any) => a.type === "BANK").reduce((s: number, a: any) => s + (Number(a.balance) || 0), 0));
    const upiBal = Number(data?.breakdown?.upi ?? accounts.filter((a: any) => a.type === "UPI").reduce((s: number, a: any) => s + (Number(a.balance) || 0), 0));

    return {
      kpiValue: fmtCurrency(totalLiquidity),
      kpiSubText: `Cash: ${fmtCurrency(cashBal)} • Bank: ${fmtCurrency(bankBal)} • UPI: ${fmtCurrency(upiBal)}`,
      rows: accounts.map((a: any) => ({
        date: a.updatedAt ? fmtDate(a.updatedAt) : "Live Balance",
        description: a.name || "Account",
        category: a.type || "LIQUIDITY",
        inflow: Number(a.balance) >= 0 ? fmtCurrency(a.balance) : "—",
        outflow: Number(a.balance) < 0 ? fmtCurrency(Math.abs(a.balance)) : "—",
        balance: fmtCurrency(a.balance || 0),
      })),
      cashIn: totalLiquidity,
      cashOut: 0,
    };
  }

  const cashIn = Number(data?.totalInflow || data?.cashIn || entries.filter((e: any) => e.type === "IN" || e.direction === "IN").reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0));
  const cashOut = Number(data?.totalOutflow || data?.cashOut || entries.filter((e: any) => e.type === "OUT" || e.direction === "OUT").reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0));
  return {
    kpiValue: fmtCurrency(cashIn - cashOut),
    kpiSubText: `Inflow: ${fmtCurrency(cashIn)} • Outflow: ${fmtCurrency(cashOut)}`,
    rows: entries.map((e: any) => ({
      date: fmtDate(e.date || e.createdAt),
      description: e.refNo || e.invoiceNumber || e.billNo || e._id?.slice(-6) || e.particulars || "—",
      category: e.category || e.voucherType || "—",
      inflow: e.type === "IN" || e.direction === "IN" || e.type === "DEBIT" ? fmtCurrency(e.amount || 0) : "—",
      outflow: e.type === "OUT" || e.direction === "OUT" || e.type === "CREDIT" ? fmtCurrency(e.amount || 0) : "—",
      balance: fmtCurrency(e.runningBalance || e.balance || 0),
    })),
    cashIn,
    cashOut,
  };
}

function transformTrialBalance(data: any): ReportData {
  const rows = toArr(data?.accounts || data);
  const totalDebit = rows.reduce((s: number, r: any) => s + (Number(r.debit) || 0), 0);
  const totalCredit = rows.reduce((s: number, r: any) => s + (Number(r.credit) || 0), 0);
  return {
    kpiValue: `Debit: ${fmtCurrency(totalDebit)} | Credit: ${fmtCurrency(totalCredit)}`,
    kpiSubText: `Difference: ${fmtCurrency(Math.abs(totalDebit - totalCredit))}`,
    rows: rows.map((r: any) => ({
      accountName: r.name || r.accountName || "—",
      debit: Number(r.debit || 0),
      credit: Number(r.credit || 0),
    })),
    totalDebit,
    totalCredit,
  };
}

function transformBalanceSheet(data: any): ReportData {
  const assets = toArr(data?.assets || data?.assetItems);
  const liabilities = toArr(data?.liabilities || data?.liabilityItems);
  const allRows = [
    ...assets.map((r: any) => ({ ...r, _side: "Assets" })),
    ...liabilities.map((r: any) => ({ ...r, _side: "Liabilities & Equity" })),
  ];
  const totalAssets = assets.reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0);
  const totalLiabilities = liabilities.reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0);
  return {
    kpiValue: fmtCurrency(totalAssets),
    kpiSubText: `Assets: ${fmtCurrency(totalAssets)} • Liabilities: ${fmtCurrency(totalLiabilities)}`,
    rows: allRows.map((r: any) => ({
      category: r._side,
      accountName: r.name || r.accountName || "—",
      amount: fmtCurrency(r.amount || r.value),
      notes: r.notes || "—",
    })),
  };
}

function transformPartyStatement(data: any): ReportData {
  const entries = toArr(data?.entries || data?.transactions || data);
  const closing = Number(data?.closingBalance ?? data?.balance ?? 0);
  const opening = Number(data?.openingBalance ?? 0);
  const limit = Number(data?.limit) || 50;
  const totalCount = Number(data?.totalEntries ?? entries.length);
  return {
    kpiValue: fmtCurrency(closing),
    kpiSubText: `Opening: ${fmtCurrency(opening)} • Closing: ${fmtCurrency(closing)}`,
    openingBalance: opening,
    closingBalance: closing,
    pagination: {
      page: Number(data?.page) || 1,
      limit,
      totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / limit)),
    },
    rows: entries.map((e: any) => ({
      date: fmtDate(e.date || e.createdAt),
      particular: e.particular || e.description || "—",
      voucherNo: e.voucherNo || e.referenceNo || "—",
      debit: fmtCurrency(e.debit || 0),
      credit: fmtCurrency(e.credit || 0),
      balance: fmtCurrency(e.runningBalance ?? e.balance ?? 0),
    })),
  };
}

function transformAllParties(data: any): ReportData {
  const rows = toArr(data);
  // API returns `partyType` (CUSTOMER/DEALER/FRANCHISE/VENDOR), never `type` —
  // reading r.type here made every row (vendors included) count as a
  // Customer, since undefined always satisfied `!r.type`.
  const customers = rows.filter((r: any) => r.partyType === "CUSTOMER" || r.partyType === "DEALER" || r.partyType === "FRANCHISE").length;
  const vendors = rows.filter((r: any) => r.partyType === "VENDOR").length;
  return {
    kpiValue: `${rows.length} Parties`,
    kpiSubText: `Customers: ${customers} • Vendors: ${vendors}`,
    rows: rows.map((r: any) => ({
      name: r.name || "—",
      phone: r.phone || r.mobile || "—",
      gst: r.gstNumber || r.gstin || "—",
      state: r.state || r.city || "—",
      // API returns `currentBalance`, not `balance`.
      balance: fmtCurrency(r.currentBalance ?? r.balance ?? r.outstanding ?? 0),
      creditLimit: fmtCurrency(r.creditLimit || 0),
    })),
  };
}

// Financial year an India GST return uses (Apr–Mar), e.g. "2025-2026" for any
// date between 2025-04-01 and 2026-03-31.
function transformStockSummary(data: any): ReportData {
  const rows = toArr(data?.rows || data);
  const totalValue = rows.reduce(
    (s: number, r: any) =>
      s + Number(r.stockValue || (Number(r.stockQty || r.currentStock || r.quantity || 0) * Number(r.purchasePrice || r.costPrice || 0))),
    0
  );
  const totalUnits = rows.reduce(
    (s: number, r: any) => s + Number(r.stockQty || r.currentStock || r.quantity || 0),
    0
  );
  return {
    kpiValue: fmtCurrency(totalValue),
    kpiSubText: `Items: ${rows.length} • Total Units: ${totalUnits}`,
    rows: rows.map((r: any) => {
      const salePrice = Number(r.salePrice ?? r.sellingPrice ?? r.customerPrice ?? r.basePrice ?? 0);
      const purchasePrice = Number(r.purchasePrice ?? r.costPrice ?? 0);
      const stockQty = Number(r.stockQty ?? r.currentStock ?? r.quantity ?? 0);
      const reservedQty = Number(r.reservedQty ?? r.reservedStock ?? 0);
      const availableQty = Number(r.availableQty ?? r.availableStock ?? Math.max(0, stockQty - reservedQty));
      const qtyForSale = Number(r.qtyForSale ?? availableQty);
      const stockValue = Number(r.stockValue ?? (stockQty > 0 ? stockQty * purchasePrice : 0));

      return {
        itemName: r.itemName || r.name || "—",
        salePrice: fmtCurrency(salePrice),
        purchasePrice: fmtCurrency(purchasePrice),
        stockQty: `${stockQty} ${r.unit || ""}`.trim(),
        availableQty: `${availableQty} ${r.unit || ""}`.trim(),
        qtyForSale: `${qtyForSale} ${r.unit || ""}`.trim(),
        reservedQty: `${reservedQty} ${r.unit || ""}`.trim(),
        stockValue: fmtCurrency(stockValue),
      };
    }),
  };
}

function transformLowStock(data: any): ReportData {
  const rows=lowStockReportRows(data).map(r=>({itemName:r.itemName,category:r.category,unit:r.unit,currentStock:String(r.stockQty),minStock:String(r.minimumStock),shortfall:String(r.shortfall),status:r.status}));
  const counts=lowStockReportCounts(rows);
  return {kpiValue:counts.total+' Items',kpiSubText:counts.lowStock+' Low Stock · '+counts.outOfStock+' Out of Stock',rows};
}

function transformStockDetail(data: any): ReportData {
  const rows = toArr(data);
  const isRowIn = (r: any) => {
    const rawQty = Number(r.quantity ?? r.baseQty ?? 0);
    const mType = String(r.movementType || r.type || "").toUpperCase();
    if (r.type === "IN" || r.direction === "IN" || mType.endsWith("_IN") || mType === "IN") return true;
    if (r.type === "OUT" || r.direction === "OUT" || mType.endsWith("_OUT") || mType === "OUT") return false;
    return rawQty >= 0;
  };

  const totalIn = rows
    .filter((r: any) => isRowIn(r))
    .reduce((s: number, r: any) => s + Math.abs(Number(r.quantity ?? r.baseQty ?? 0)), 0);
  const totalOut = rows
    .filter((r: any) => !isRowIn(r))
    .reduce((s: number, r: any) => s + Math.abs(Number(r.quantity ?? r.baseQty ?? 0)), 0);

  return {
    kpiValue: `${rows.length} Movements`,
    kpiSubText: `In: ${totalIn} • Out: ${totalOut}`,
    rows: rows.map((r: any) => {
      const rawQty = Number(r.quantity ?? r.baseQty ?? 0);
      const absQty = Math.abs(rawQty);
      const isIn = isRowIn(r);
      return {
        date: fmtDate(r.date || r.createdAt),
        itemName: r.item?.name || r.itemName || "—",
        type: r.type || r.movementType || "—",
        quantityIn: isIn ? String(absQty) : "—",
        quantityOut: !isIn ? String(absQty) : "—",
        balance: String(Number(r.runningBalance || r.stockAfter || 0)),
      };
    }),
  };
}

function transformItemDetail(data: any): ReportData {
  const rawRows = Array.isArray(data) ? data : (data?.data || data?.rows || []);
  const rows = toArr(rawRows);
  return {
    kpiValue: `${rows.length} Items`,
    kpiSubText: "Active catalog items",
    rows: rows.map((r: any) => {
      const saleRate = Number(
        r.saleRate ?? r.basePrice ?? r.sellingPrice ?? r.customerPrice ?? r.inventoryBasePrice ?? r.price ?? 0
      );
      const purchaseRate = Number(
        r.purchaseRate ?? r.costPrice ?? r.purchasePrice ?? r.inventoryCostPrice ?? 0
      );
      const taxVal = r.taxPercent !== undefined && r.taxPercent !== null && r.taxPercent !== ""
        ? r.taxPercent
        : r.gstRate !== undefined && r.gstRate !== null && r.gstRate !== ""
        ? r.gstRate
        : undefined;

      return {
        name: r.name || "—",
        sku: r.sku || r.code || "—",
        hsn: r.hsnCode || r.hsn || "—",
        unit: r.unit || "—",
        saleRate: fmtCurrency(saleRate),
        purchaseRate: fmtCurrency(purchaseRate),
        tax: taxVal !== undefined ? `${taxVal}%` : "—",
        _rawSaleRate: saleRate,
        _rawPurchaseRate: purchaseRate,
      };
    }),
  };
}

function transformExpenses(data: any): ReportData {
  const rows = toArr(data);
  const total = rows.reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0);
  const paid = rows.filter((r: any) => r.status === "PAID").reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0);
  return {
    kpiValue: fmtCurrency(total),
    kpiSubText: `Paid: ${fmtCurrency(paid)} • Pending: ${fmtCurrency(total - paid)}`,
    rows: rows.map((r: any) => ({
      date: fmtDate(r.date || r.createdAt),
      category: r.category?.name || r.categoryName || r.category || "—",
      description: r.description || r.narration || "—",
      paymentMode: r.paymentMode || r.paymentType || "—",
      amount: fmtCurrency(r.amount),
      status: r.status || "—",
    })),
  };
}

function transformSaleOrders(data: any): ReportData {
  const rows = toArr(data);
  const pending = rows.filter((r: any) => r.status === "PENDING").length;
  const total = rows.reduce((s: number, r: any) => s + (Number(r.totalAmount) || Number(r.total) || 0), 0);
  return {
    kpiValue: fmtCurrency(total),
    kpiSubText: `Orders: ${rows.length} • Pending: ${pending}`,
    rows: rows.map((r: any) => ({
      date: fmtDate(r.createdAt || r.date),
      orderNo: r.orderNumber || r.id?.slice(-6) || "—",
      customer: r.customerName || r.customer?.name || "—",
      amount: fmtCurrency(r.totalAmount || r.total),
      status: r.status || "—",
    })),
  };
}

function transformSaleOrderItems(data: any): ReportData {
  const rows = toArr(data);
  const totalQty = rows.reduce((s: number, r: any) => s + (Number(r.quantity) || 0), 0);
  const totalAmount = rows.reduce((s: number, r: any) => s + (Number(r.totalAmount) || 0), 0);
  return {
    kpiValue: `${totalQty} Units`,
    kpiSubText: `${rows.length} line items • ${fmtCurrency(totalAmount)}`,
    rows: rows.map((r: any) => ({
      date: fmtDate(r.orderDate || r.date),
      orderNo: r.orderNumber || r.orderId?.slice(-6) || "—",
      customer: r.customerName || r.customer?.name || "—",
      item: r.productName || r.item || "—",
      quantity: r.quantity ?? 0,
      rate: fmtCurrency(r.unitPrice),
      amount: fmtCurrency(r.totalAmount),
    })),
  };
}

function transformGstRateReport(apiData: any): ReportData {
  // Backend returns: { data: GstRateRow[], totalTaxIn: number, totalTaxOut: number }
  const rows: any[] = Array.isArray(apiData?.data) ? apiData.data : [];
  const totalTaxIn: number = apiData?.totalTaxIn ?? 0;
  const totalTaxOut: number = apiData?.totalTaxOut ?? 0;
  const netGst = totalTaxIn - totalTaxOut;
  return {
    kpiValue: rows.length > 0 ? fmtCurrency(totalTaxIn, { decimals: 2 }) : "—",
    kpiSubText: rows.length > 0
      ? `Tax In: ${fmtCurrency(totalTaxIn, { decimals: 2 })} | Tax Out: ${fmtCurrency(totalTaxOut, { decimals: 2 })} | Net: ${fmtCurrency(netGst, { decimals: 2 })}`
      : "No GST data found",
    rows: rows.map((r: any) => ({
      taxName: r.taxName ?? "—",
      taxPercent: r.taxPercent != null ? `${r.taxPercent}%` : "—",
      taxableSaleAmount: fmtCurrency(r.taxableSaleAmount ?? 0, { decimals: 2 }),
      taxIn: fmtCurrency(r.taxIn ?? 0, { decimals: 2 }),
      taxablePurchaseAmount: fmtCurrency(r.taxablePurchaseAmount ?? 0, { decimals: 2 }),
      taxOut: fmtCurrency(r.taxOut ?? 0, { decimals: 2 }),
      _rawTaxableSale: Number(r.taxableSaleAmount) || 0,
      _rawTaxIn: Number(r.taxIn) || 0,
      _rawTaxablePurchase: Number(r.taxablePurchaseAmount) || 0,
      _rawTaxOut: Number(r.taxOut) || 0,
    })),
  };
}

function transformItemReportByParty(data: any): ReportData {
  const rawRows = toArr(data?.rows || data);
  const rows = rawRows.map((r: any) => {
    const saleQty = Number(r.saleQuantity ?? r.saleQty ?? 0);
    const saleAmt = Number(r.saleAmount ?? r.saleValue ?? 0);
    const purchaseQty = Number(r.purchaseQuantity ?? r.purchaseQty ?? 0);
    const purchaseAmt = Number(r.purchaseAmount ?? r.purchaseValue ?? 0);

    return {
      partyName: r.partyName || r.customerName || r.vendorName || "—",
      itemName: r.itemName || r.name || "—",
      saleQuantity: saleQty,
      saleAmount: fmtCurrency(saleAmt),
      purchaseQuantity: purchaseQty,
      purchaseAmount: fmtCurrency(purchaseAmt),
      _rawSaleQty: saleQty,
      _rawSaleAmt: saleAmt,
      _rawPurchaseQty: purchaseQty,
      _rawPurchaseAmt: purchaseAmt,
    };
  });

  const totalSaleQty = rows.reduce((s: number, r: any) => s + r._rawSaleQty, 0);
  const totalSaleAmt = rows.reduce((s: number, r: any) => s + r._rawSaleAmt, 0);
  const totalPurchaseQty = rows.reduce((s: number, r: any) => s + r._rawPurchaseQty, 0);
  const totalPurchaseAmt = rows.reduce((s: number, r: any) => s + r._rawPurchaseAmt, 0);

  return {
    kpiValue: `${rows.length} Records`,
    kpiSubText: `Sales: ${fmtCurrency(totalSaleAmt)} • Purchases: ${fmtCurrency(totalPurchaseAmt)}`,
    totalSaleQty,
    totalSaleAmt,
    totalPurchaseQty,
    totalPurchaseAmt,
    rows,
  };
}

function transformItemWiseProfitLoss(data: any): ReportData {
  const rawRows = toArr(data?.rows || data);
  const rows = rawRows.map((r: any) => {
    const sale = Number(r.sale ?? 0);
    const saleReturn = Number(r.saleReturn ?? r.creditNote ?? 0);
    const purchase = Number(r.purchase ?? 0);
    const purchaseReturn = Number(r.purchaseReturn ?? r.debitNote ?? 0);
    const openingStock = Number(r.openingStock ?? 0);
    const closingStock = Number(r.closingStock ?? 0);
    const taxReceivable = Number(r.taxReceivable ?? 0);
    const taxPayable = Number(r.taxPayable ?? 0);
    const mfgCost = Number(r.mfgCost ?? 0);
    const consumptionCost = Number(r.consumptionCost ?? 0);
    const netProfitLoss = Number(r.netProfitLoss ?? r.profit ?? 0);

    return {
      itemName: r.itemName || r.name || "—",
      sale: fmtCurrency(sale),
      saleReturn: fmtCurrency(saleReturn),
      purchase: fmtCurrency(purchase),
      purchaseReturn: fmtCurrency(purchaseReturn),
      openingStock: fmtCurrency(openingStock),
      closingStock: fmtCurrency(closingStock),
      taxReceivable: fmtCurrency(taxReceivable),
      taxPayable: fmtCurrency(taxPayable),
      mfgCost: fmtCurrency(mfgCost),
      consumptionCost: fmtCurrency(consumptionCost),
      netProfitLoss: fmtCurrency(netProfitLoss),
      _rawSale: sale,
      _rawSaleReturn: saleReturn,
      _rawPurchase: purchase,
      _rawPurchaseReturn: purchaseReturn,
      _rawOpeningStock: openingStock,
      _rawClosingStock: closingStock,
      _rawTaxReceivable: taxReceivable,
      _rawTaxPayable: taxPayable,
      _rawMfgCost: mfgCost,
      _rawConsumptionCost: consumptionCost,
      _rawNetProfitLoss: netProfitLoss,
    };
  });

  const totalSale = rows.reduce((s: number, r: any) => s + r._rawSale, 0);
  const totalNetProfit = rows.reduce((s: number, r: any) => s + r._rawNetProfitLoss, 0);

  return {
    kpiValue: `${rows.length} Items`,
    kpiSubText: `Total Sale: ${fmtCurrency(totalSale)} • Net Profit/Loss: ${fmtCurrency(totalNetProfit)}`,
    rows,
  };
}

function transformPartyProfitLoss(data: any): ReportData {
  const rows = toArr(data);
  const totalProfit = rows.reduce((s: number, r: any) => s + (Number(r.profit) || 0), 0);
  return {
    kpiValue: fmtCurrency(totalProfit, { decimals: 2 }),
    kpiSubText: `${rows.length} ${rows.length === 1 ? "party" : "parties"}`,
    rows: rows.map((r: any) => ({
      partyName: r.partyName || "—",
      totalSales: fmtCurrency(r.totalSales, { decimals: 2 }),
      totalCost: r.costUnavailable ? "Cost unavailable" : fmtCurrency(r.totalCost, { decimals: 2 }),
      profit: fmtCurrency(r.profit, { decimals: 2 }),
      // margin is explicitly null (not 0) when totalSales is 0 — never divide
      // by zero into Infinity/NaN, and never let that look like a real 0%.
      margin: r.margin === null || r.margin === undefined ? "—" : `${Number(r.margin).toFixed(2)}%`,
    })),
  };
}

function transformPartyReportByItem(data: any): ReportData {
  const rows = toArr(data);
  const totalQuantity = rows.reduce((s: number, r: any) => s + (Number(r.quantity) || 0), 0);
  const totalAmount = rows.reduce((s: number, r: any) => s + (Number(r.amount) || 0), 0);
  return {
    kpiValue: `${totalQuantity} Items`,
    kpiSubText: `${rows.length} ${rows.length === 1 ? "transaction" : "transactions"} • ${fmtCurrency(totalAmount, { decimals: 2 })} total`,
    rows: rows.map((r: any) => ({
      partyName: r.partyName || "—",
      itemName: r.itemName || "—",
      quantity: String(r.quantity ?? 0),
      amount: fmtCurrency(r.amount, { decimals: 2 }),
      date: fmtDate(r.date),
    })),
  };
}

function transformSalePurchaseByParty(data: any): ReportData {
  const rows = toArr(data);
  const totalSale = rows.reduce((s: number, r: any) => s + (Number(r.totalSale) || 0), 0);
  const totalPurchase = rows.reduce((s: number, r: any) => s + (Number(r.totalPurchase) || 0), 0);
  return {
    kpiValue: `${rows.length} ${rows.length === 1 ? "Record" : "Records"}`,
    kpiSubText: `Sale: ${fmtCurrency(totalSale, { decimals: 2 })} • Purchase: ${fmtCurrency(totalPurchase, { decimals: 2 })}`,
    rows: rows.map((r: any) => ({
      partyName: r.partyName || "—",
      totalSale: fmtCurrency(r.totalSale, { decimals: 2 }),
      totalPurchase: fmtCurrency(r.totalPurchase, { decimals: 2 }),
      net: fmtCurrency(r.net, { decimals: 2 }),
    })),
  };
}

function transformSalePurchaseByPartyGroup(data: any): ReportData {
  const rows = toArr(data);
  const totalSale = rows.reduce((s: number, r: any) => s + (Number(r.totalSale) || 0), 0);
  const totalPurchase = rows.reduce((s: number, r: any) => s + (Number(r.totalPurchase) || 0), 0);
  return {
    kpiValue: `${rows.length} ${rows.length === 1 ? "Group" : "Groups"}`,
    kpiSubText: `Sale: ${fmtCurrency(totalSale, { decimals: 2 })} • Purchase: ${fmtCurrency(totalPurchase, { decimals: 2 })}`,
    rows: rows.map((r: any) => ({
      groupName: r.groupName || "—",
      totalSale: fmtCurrency(r.totalSale, { decimals: 2 }),
      totalPurchase: fmtCurrency(r.totalPurchase, { decimals: 2 }),
      net: fmtCurrency(r.net, { decimals: 2 }),
    })),
  };
}

function transformGeneric(data: any, meta?: ReportMeta): ReportData {
  const rows = toArr(data);
  const totalAmount = rows.reduce((s: number, r: any) => {
    return s + (Number(r.amount || r.total || r.value || r.netAmount) || 0);
  }, 0);
  return {
    kpiValue: rows.length > 0 ? (totalAmount > 0 ? fmtCurrency(totalAmount) : `${rows.length} Records`) : "—",
    kpiSubText: rows.length > 0 ? `${rows.length} records found` : "No records found",
    rows: rows.map((r: any) => {
      if (meta?.columns) {
        const row: Record<string, any> = {};
        meta.columns.forEach((col) => {
          const val = r[col.key];
          if (val !== undefined && val !== null && val !== "") {
            if (col.key === "category" && typeof val === "string") {
              row[col.key] = formatCategory(val);
            } else if (col.key === "items" && (typeof val === "number" || (!isNaN(Number(val)) && !Array.isArray(val) && !String(val).includes(",")))) {
              row[col.key] = Number(val);
            } else {
              row[col.key] = Array.isArray(val) ? val.join(", ") : val;
            }
          } else if (col.key === "date") {
            row[col.key] = fmtDate(r.date || r.createdAt);
          } else if (["amount", "total", "value", "cost"].some((k) => col.key.toLowerCase().includes(k))) {
            row[col.key] = fmtCurrency(r[col.key] || r.amount || 0);
          } else {
            row[col.key] = r[col.key] || "—";
          }
        });
        if (r.itemNames) row.itemNames = r.itemNames;
        return row;
      }
      return {
        date: fmtDate(r.date || r.createdAt),
        description: r.description || r.name || r.particulars || "—",
        amount: fmtCurrency(r.amount || r.total || r.value),
        status: r.status || "—",
      };
    }),
  };
}

function transformItemDiscountReport(data: any, meta?: ReportMeta): ReportData {
  const rawRows = Array.isArray(data) ? data : (data?.data || []);
  const rows = toArr(rawRows);
  
  const totalDiscount = rows.reduce((s: number, r: any) => {
    return s + (Number(r.discountAmount || r.totalDiscountAmount) || 0);
  }, 0);

  return {
    kpiValue: rows.length > 0 ? fmtCurrency(totalDiscount) : "—",
    kpiSubText: rows.length > 0 ? `${rows.length} records found` : "No records found",
    rows: rows.map((r: any) => {
      const totalSales = Number(r.totalSales || r.totalSaleAmount || 0);
      const discountAmount = Number(r.discountAmount || r.totalDiscountAmount || 0);
      const discountPct = r.discountPct !== undefined ? Number(r.discountPct) : (totalSales > 0 ? (discountAmount / totalSales) * 100 : 0);
      const netAmount = r.netAmount !== undefined ? Number(r.netAmount) : Math.max(0, totalSales - discountAmount);

      return {
        itemName: r.itemName || "—",
        totalSales: fmtCurrency(totalSales),
        discountAmount: fmtCurrency(discountAmount),
        discountPct: `${discountPct.toFixed(2)}%`,
        netAmount: fmtCurrency(netAmount),
      };
    }),
  };
}

function transformGstPartyReport(gstr1Data: any, gstr2Data: any): ReportData {
  const sales = (gstr1Data?.sale || []) as any[];
  const saleReturns = (gstr1Data?.saleReturn || []) as any[];
  const creditNotes = (gstr1Data?.creditNotes || []) as any[];

  const purchases = (gstr2Data?.data || []) as any[];
  const debitNotes = (gstr2Data?.debitNotes || []) as any[];

  interface PartySummary {
    partyName: string;
    saleTax: number;
    purchaseTax: number;
  }

  const partyMap = new Map<string, PartySummary>();

  const getParty = (name: string, gstin?: string): PartySummary => {
    const cleanGstin = (gstin || "").trim().replace(/[—\-]/g, "");
    const cleanName = (name || "").trim() || "Cash Customer";
    const key = cleanGstin.length > 5 ? `gstin_${cleanGstin.toUpperCase()}` : `name_${cleanName.toLowerCase()}`;
    let entry = partyMap.get(key);
    if (!entry) {
      entry = { partyName: cleanName, saleTax: 0, purchaseTax: 0 };
      partyMap.set(key, entry);
    }
    return entry;
  };

  // Sales
  for (const s of sales) {
    const entry = getParty(s.partyName, s.gstin || s.customerGstin);
    entry.saleTax += Number(s.totalTax ?? ((s.cgst || 0) + (s.sgst || 0) + (s.igst || 0) + (s.cessAmount || 0)));
  }

  // Sales Returns
  for (const sr of saleReturns) {
    const entry = getParty(sr.partyName, sr.gstin || sr.customerGstin);
    entry.saleTax -= Number(sr.totalTax ?? ((sr.cgst || 0) + (sr.sgst || 0) + (sr.igst || 0) + (sr.cessAmount || 0)));
  }

  // Credit Notes
  for (const cn of creditNotes) {
    const entry = getParty(cn.partyName, cn.gstin);
    const tax = Math.abs(Number(cn.totalTax ?? ((cn.cgst || 0) + (cn.sgst || 0) + (cn.igst || 0))));
    entry.saleTax -= tax;
  }

  // Purchases
  for (const p of purchases) {
    const entry = getParty(p.vendorName, p.vendorGstin);
    entry.purchaseTax += Number(p.totalTax ?? ((p.cgst || 0) + (p.sgst || 0) + (p.igst || 0) + (p.cessAmount || 0)));
  }

  // Debit Notes
  for (const dn of debitNotes) {
    const entry = getParty(dn.vendorName, dn.vendorGstin);
    const tax = Math.abs(Number(dn.totalTax ?? ((dn.cgst || 0) + (dn.sgst || 0) + (dn.igst || 0))));
    entry.purchaseTax -= tax;
  }

  const rows = Array.from(partyMap.values())
    .map((p) => ({
      partyName: p.partyName,
      saleTax: fmtCurrency(p.saleTax, { decimals: 2 }),
      purchaseTax: fmtCurrency(p.purchaseTax, { decimals: 2 }),
      _rawSaleTax: Number(p.saleTax.toFixed(2)),
      _rawPurchaseTax: Number(p.purchaseTax.toFixed(2)),
    }))
    .filter((p) => Math.abs(p._rawSaleTax) > 0 || Math.abs(p._rawPurchaseTax) > 0)
    .sort((a, b) => a.partyName.localeCompare(b.partyName));

  const totalSaleTax = rows.reduce((s, r) => s + r._rawSaleTax, 0);
  const totalPurchaseTax = rows.reduce((s, r) => s + r._rawPurchaseTax, 0);

  return {
    kpiValue: fmtCurrency(totalSaleTax, { decimals: 2 }),
    kpiSubText: `Sale Tax: ${fmtCurrency(totalSaleTax, { decimals: 2 })} • Purchase / Expense Tax: ${fmtCurrency(totalPurchaseTax, { decimals: 2 })}`,
    tax: totalSaleTax,
    taxPayable: totalPurchaseTax,
    rows,
  };
}

function transformTdsPayable(apiData: any): ReportData {
  const rows: any[] = Array.isArray(apiData?.data) ? apiData.data : [];
  const totalTds: number = apiData?.totalTds ?? 0;
  return {
    kpiValue: rows.length > 0 ? fmtCurrency(totalTds, { decimals: 2 }) : "—",
    kpiSubText: rows.length > 0 ? `${rows.length} transaction(s) found` : "No TDS payable records found",
    tdsTotal: totalTds,
    transactionCount: rows.length,
    rows: rows.map((r: any) => {
      const tdsAmount = Number(r.tdsAmount) || 0;
      const tdsBase = Number(r.taxableAmount ?? r.totalAmount) || 0;
      const netPayment = (Number(r.totalAmount) || 0) - tdsAmount;
      return {
        date: fmtDate(r.date),
        partyName: r.partyName || "—",
        documentNo: r.billNo || r.invoiceNo || "—",
        section: r.section || "—",
        tdsBase: fmtCurrency(tdsBase, { decimals: 2 }),
        tdsRate: r.rate != null ? `${r.rate}%` : "—",
        tdsAmount: fmtCurrency(tdsAmount, { decimals: 2 }),
        netPayment: fmtCurrency(netPayment, { decimals: 2 }),
        status: "Deducted",
        _rawTdsAmount: tdsAmount,
      };
    }),
  };
}

function transformTdsReceivable(apiData: any): ReportData {
  const rows: any[] = Array.isArray(apiData?.data) ? apiData.data : [];
  const totalTds: number = apiData?.totalTds ?? 0;
  return {
    kpiValue: rows.length > 0 ? fmtCurrency(totalTds, { decimals: 2 }) : "—",
    kpiSubText: rows.length > 0 ? `${rows.length} transaction(s) found` : "No TDS receivable records found",
    tdsTotal: totalTds,
    transactionCount: rows.length,
    rows: rows.map((r: any) => {
      const tdsAmount = Number(r.tdsAmount) || 0;
      const tdsBase = Number(r.taxableAmount ?? r.totalAmount) || 0;
      const netReceived = (Number(r.totalAmount) || 0) - tdsAmount;
      return {
        date: fmtDate(r.date),
        partyName: r.partyName || "—",
        documentNo: r.invoiceNo || r.billNo || "—",
        section: r.section || "—",
        tdsBase: fmtCurrency(tdsBase, { decimals: 2 }),
        tdsRate: r.rate != null ? `${r.rate}%` : "—",
        tdsAmount: fmtCurrency(tdsAmount, { decimals: 2 }),
        netPayment: fmtCurrency(netReceived, { decimals: 2 }),
        status: "Deducted",
        _rawTdsAmount: tdsAmount,
      };
    }),
  };
}

function transformFranchiseDues(data: any): ReportData {
  const rows = toArr(data);
  const totalDues = rows.reduce((s: number, r: any) => s + (Number(r.outstandingAmount) || 0), 0);
  return {
    kpiValue: fmtCurrency(totalDues),
    kpiSubText: `${rows.length} Franchise Account(s)`,
    rows: rows.map((r: any) => ({
      name: r.name || "—",
      owner: r.ownerName || "—",
      contact: r.contactNum || "—",
      creditLimit: fmtCurrency(r.creditLimit || 0),
      walletBalance: fmtCurrency(r.walletBalance || 0),
      dueBalance: fmtCurrency(r.outstandingAmount || 0),
      status: r.status || "ACTIVE",
    })),
  };
}

function transformFranchisePerformance(data: any): ReportData {
  const rows = toArr(data);
  const totalSales = rows.reduce((s: number, r: any) => s + (Number(r.totalSales) || 0), 0);
  const totalExpenses = rows.reduce((s: number, r: any) => s + (Number(r.totalExpenses) || 0), 0);
  return {
    kpiValue: fmtCurrency(totalSales),
    kpiSubText: `Sales: ${fmtCurrency(totalSales)} • Expenses: ${fmtCurrency(totalExpenses)}`,
    rows: rows.map((r: any) => ({
      name: r.name || "—",
      location: r.location || "—",
      totalSales: fmtCurrency(r.totalSales || 0),
      totalExpenses: fmtCurrency(r.totalExpenses || 0),
      netPerformance: fmtCurrency((Number(r.totalSales) || 0) - (Number(r.totalExpenses) || 0)),
      ordersCount: String(r.ordersCount || 0),
      status: r.status || "ACTIVE",
    })),
  };
}

// Explicit mapping from the real Production model (see
// ProductionService.getProductionHistory / GET /api/production/history) —
// productionBatchCode/quantity/actualYield/currentStage/producedAt are the
// actual field names; nothing here is invented or generically defaulted.
function transformBatchHistory(data: any): ReportData {
  const rows = toArr(data);
  const completed = rows.filter((r: any) => r.status === "COMPLETED").length;
  return {
    kpiValue: `${rows.length} Batches / Runs`,
    kpiSubText: `Completed: ${completed} • Active: ${rows.length - completed}`,
    rows: rows.map((r: any) => ({
      batchNumber: r.productionBatchCode || r.id?.slice(-6) || "—",
      productName: r.recipe?.product?.name || r.recipe?.name || "—",
      targetYield: `${r.quantity ?? 0} units`,
      actualYield: r.actualYield !== null && r.actualYield !== undefined ? `${r.actualYield} units` : "Pending",
      status: r.status || "—",
      stage: r.currentStage || "—",
      date: fmtDate(r.producedAt),
    })),
  };
}

// Same Production model/endpoint as transformBatchHistory (filtered to
// status=PLANNED server-side) — same real field names apply. Production has
// no `priority` column at all, so that column stays "—" rather than a
// fabricated default.
function transformProductionPlanning(data: any): ReportData {
  const rows = toArr(data);
  return {
    kpiValue: `${rows.length} Scheduled Plans`,
    kpiSubText: "Planned manufacturing output targets",
    rows: rows.map((r: any) => ({
      planNo: r.productionBatchCode || r.id?.slice(-6) || "—",
      productName: r.recipe?.product?.name || r.recipe?.name || "—",
      targetQuantity: `${r.quantity ?? 0} units`,
      scheduledStart: fmtDate(r.startTime || r.producedAt),
      status: r.status || "—",
      priority: "—",
    })),
  };
}

function transformQCReport(data: any): ReportData {
  const rows = toArr(data);
  const pending = rows.filter((r: any) => (r.qcStatus || r.status) === "PENDING").length;
  return {
    kpiValue: `${rows.length} Inspection Audit(s)`,
    kpiSubText: `Pending: ${pending} • Audited: ${rows.length - pending}`,
    rows: rows.map((q: any) => ({
      batchNo: q.batchNumber || q.productionCode || q.id?.slice(-6) || "—",
      product: q.product?.name || q.production?.recipe?.name || q.recipe?.name || "—",
      inspector: q.inspector?.name || q.inspectorName || "QA Staff",
      result: q.qcStatus || q.status || "PENDING",
      score: q.qcScore ? `${q.qcScore}%` : "—",
      notes: q.qcRemarks || q.notes || "—",
      date: fmtDate(q.createdAt),
    })),
  };
}

function transformMaterialConsumption(data: any): ReportData {
  const rows = toArr(data);
  const totalValue = rows.reduce((s: number, r: any) => s + (Number(r.value) || 0), 0);
  return {
    kpiValue: fmtCurrency(totalValue),
    kpiSubText: `${rows.length} Material Consumption Logs`,
    rows: rows.map((r: any) => ({
      date: fmtDate(r.date || r.createdAt),
      rawMaterial: r.itemName || r.item?.name || "—",
      sku: r.sku || r.item?.sku || "—",
      quantityConsumed: String(r.quantity || r.qty || 0),
      unit: r.unit || r.item?.unit || "—",
      type: r.consumptionType || r.movementType || "Consumption",
      value: fmtCurrency(r.value || 0),
    })),
  };
}

function transformPackaging(data: any): ReportData {
  const rows = toArr(data);
  return {
    kpiValue: `${rows.length} Cartons`,
    kpiSubText: "Packaged box records",
    rows: rows.map((c: any) => ({
      cartonNo: c.cartonCode || c.cartonNumber || c.id?.slice(-6) || "—",
      batchNo: c.batch?.batchNumber || c.batchId || "—",
      size: c.cartonSize || "Standard",
      units: String(c.unitsPerCarton || 0),
      date: fmtDate(c.createdAt),
    })),
  };
}

// ─── Fetch Dispatcher ─────────────────────────────────────────────────────────

async function fetchReport(
  label: string,
  params: { startDate: string; endDate: string; search?: string; page?: number; limit?: number; partyId?: string; partyType?: string; franchiseId?: string }
): Promise<ReportData> {
  const meta = REPORT_METADATA[label];
  try {
    switch (label) {
      // Production
      case "Batch Manufacturing History":
        return transformBatchHistory((await productionApi.getHistory(params)).data);
      case "Production Planning":
        return transformProductionPlanning((await productionApi.getHistory({ ...params, status: "PLANNED" })).data);
      case "QC & Inspection Report":
        return transformQCReport((await productionApi.getPendingQC(params)).data);
      case "Material Consumption Report":
        return transformMaterialConsumption((await inventoryApi.getRawMaterialConsumption(params)).data);
      case "Wastage & Scrap Report": {
        // Map generic params to waste API's expected fields
        const wasteParams = {
          dateFrom: params.startDate,
          dateTo: params.endDate,
        } as any;
        const res = await wasteApi.getAll(wasteParams);
        const wasteRows = toArr(res.data);
        const totalQty = wasteRows.reduce((s: number, w: any) => s + (Number(w.quantity) || 0), 0);
        return {
          kpiValue: `${totalQty} Units Waste`,
          kpiSubText: `${wasteRows.length} scrap entries recorded`,
          rows: wasteRows.map((w: any) => ({
            date: fmtDate(w.createdAt || w.date),
            item: w.inventoryItem?.name || w.item?.name || w.itemName || "—",
            quantity: String(w.quantity || 0),
            reason: w.reason || "Damaged / Spoiled",
            note: w.note || "—",
          })),
        };
      }


      case "Formulation & Recipe Costing": {
        const res = await recipesApi.getAll();
        const recipes = toArr(res.data);
        return {
          kpiValue: `${recipes.length} Recipes`,
          kpiSubText: "Standard recipe master formulations",
          rows: recipes.map((rec: any) => ({
            recipeName: rec.name || "—",
            productName: rec.product?.name || rec.category || "—",
            batchSize: `${rec.batchSize || 1} units`,
            ingredientsCount: `${rec.ingredients?.length || 0} items`,
            costPerUnit: fmtCurrency(rec.costPerUnit || rec.estimatedCost || 0),
          })),
        };
      }
      case "Packaging":
      case "Packaging & Cartons":
        return transformPackaging((await cartonApi.getAll(params)).data);

      // Inventory Ledger
      case "Raw Material Ledger": {
        const res = await inventoryApi.getRawMaterialLedger(undefined);
        const entries = toArr(res.data);
        return {
          kpiValue: `${entries.length} Ledger Entries`,
          kpiSubText: "Raw material movements and balances",
          rows: entries.map((e: any) => ({
            date: fmtDate(e.date || e.createdAt),
            itemName: e.itemName || e.item?.name || "—",
            sku: e.sku || e.item?.sku || "—",
            transactionType: e.transactionType || e.type || "—",
            inwardQty: e.inwardQty ? String(Number(e.inwardQty).toFixed(2)) : "—",
            outwardQty: e.outwardQty ? String(Number(e.outwardQty).toFixed(2)) : "—",
            runningBalance: String(Number(e.runningBalance || 0).toFixed(2)),
            unit: e.unit || e.item?.unit || "—",
            actor: e.actor || e.actorName || "System",
          })),
        };
      }
      case "Stock Movement History":
        return transformStockDetail((await inventoryApi.getMovements(params)).data);
      case "Inward & GRN Movements": {
        const res = await inventoryApi.getMovements({ ...params, type: "IN" });
        const rows = toArr(res.data).filter((r: any) => r.type === "IN" || r.direction === "IN");
        return {
          kpiValue: `${rows.length} Receipts`,
          kpiSubText: "Inward stock receipts",
          rows: rows.map((r: any) => ({
            date: fmtDate(r.date || r.createdAt),
            itemName: r.item?.name || r.itemName || "—",
            reference: r.reference || r.referenceNo || "GRN",
            quantityIn: String(Number(r.quantity || 0)),
            balance: String(Number(r.runningBalance || r.stockAfter || 0)),
          })),
        };
      }
      case "Outward & Dispatch Movements": {
        const res = await inventoryApi.getMovements({ ...params, type: "OUT" });
        const rows = toArr(res.data).filter((r: any) => r.type === "OUT" || r.direction === "OUT");
        return {
          kpiValue: `${rows.length} Dispatches`,
          kpiSubText: "Stock issues and dispatches",
          rows: rows.map((r: any) => ({
            date: fmtDate(r.date || r.createdAt),
            itemName: r.item?.name || r.itemName || "—",
            reference: r.reference || r.referenceNo || "DISPATCH",
            quantityOut: String(Number(r.quantity || 0)),
            balance: String(Number(r.runningBalance || r.stockAfter || 0)),
          })),
        };
      }
      case "Stock Adjustments & Reconciliation": {
        const res = await inventoryApi.getMovements({ ...params, type: "ADJUSTMENT" });
        return transformStockDetail(res.data);
      }
      case "Finished Goods Stock":
        return transformStockSummary((await inventoryApi.getInventory()).data);

      // Inventory
      case "Stock summary":
        return transformStockSummary((await reportsApi.getStockSummary(params)).data);
      case "Item Report By Party":
        return transformItemReportByParty((await reportsApi.getItemByParty(params)).data);
      case "Item Wise Profit And Loss":
        return transformItemWiseProfitLoss((await reportsApi.getItemProfitLoss(params)).data);
      case "Item Category Wise Profit And Loss":
        return transformGeneric((await reportsApi.getItemCategoryProfitLoss(params)).data, meta);
      case "Low Stock Summary":
        return transformLowStock((await inventoryApi.getAlerts({ franchiseId: params?.franchiseId, asOfDate: params?.endDate })).data);
      case "Stock Detail":
        return transformStockDetail((await inventoryApi.getMovements(params)).data);
      case "Item Detail":
        return transformItemDetail((await productsFullApi.getAll({ ...params, includeAll: true })).data);
      case "Sale/ Purchase Report By Item Category":
        return transformGeneric((await reportsApi.getSalePurchaseByCategory(params)).data, meta);
      case "Stock Summary Report By Item Category":
        return transformGeneric((await reportsApi.getStockByCategory(params)).data, meta);
      case "Item Wise Discount":
        return transformItemDiscountReport((await reportsApi.getItemDiscount(params)).data, meta);

      // Financial - Statements & P&L
      case "Sale":
        return transformSales((await reportsApi.getSales(params)).data);
      case "Purchase":
        return transformPurchases((await reportsApi.getPurchases(params)).data);
      case "Day book":
        return transformDayBook((await reportsApi.getDayBook(params)).data);
      case "All Transactions":
        return transformTransactions((await reportsApi.getAllTransactions(params)).data);
      case "Profit And Loss":
        return transformProfitLoss((await reportsApi.getProfit(params)).data);
      case "Bill Wise Profit":
        return transformBillWiseProfit((await reportsApi.getBillWiseProfit(params)).data);
      case "Cash flow":
        return transformCashFlow((await reportsApi.getCashFlow(params)).data);
      case "Trial Balance Report":
        return transformTrialBalance((await reportsApi.getTrialBalance(params)).data);
      case "Balance Sheet":
        return transformBalanceSheet((await reportsApi.getBalanceSheet(params)).data);

      // GSTR-1/2/3B/9, HSN Summary and SAC moved to dedicated pages under
      // /reports/gst/* — see the "GST Reports" sidebar section.

      // Financial - Taxes
      case "GST Report": {
        const [gstr1Res, gstr2Res] = await Promise.all([
          reportsApi.getGSTR1(params).catch(() => ({ data: { sale: [], creditNotes: [] } })),
          reportsApi.getGSTR2(params).catch(() => ({ data: { data: [], debitNotes: [] } })),
        ]);
        return transformGstPartyReport(gstr1Res.data, gstr2Res.data);
      }
      case "GST Rate Report":
        return transformGstRateReport((await reportsApi.getGstRateReport(params)).data);
      case "Form No. 27EQ":
        return transformGeneric((await reportsApi.getForm27eq(params)).data, meta);
      case "TCS Receivable":
        return transformGeneric((await reportsApi.getTcsReceivable(params)).data, meta);
      case "TDS Payable":
        return transformTdsPayable((await reportsApi.getTdsPayable(params)).data);
      case "TDS Receivable":
        return transformTdsReceivable((await reportsApi.getTdsReceivable(params)).data);

      // Financial - Expenses & Orders & Banking
      case "Expense":
        return transformExpenses((await reportsApi.getExpenses(params)).data);
      case "Expense Category Report":
        return transformGeneric((await reportsApi.getExpenseCategory(params)).data, meta);
      case "Expense Item Report":
        return transformGeneric((await reportsApi.getExpenseItem(params)).data, meta);
      case "Sale Orders":
        return transformSaleOrders((await reportsApi.getSaleOrdersReport(params)).data);
      case "Sale Order Item":
        return transformSaleOrderItems((await reportsApi.getSaleOrderItemsReport(params)).data);
      case "Bank Statement":
        return transformGeneric((await reportsApi.getBankStatement(params)).data, meta);
      case "Discount Report":
        return transformGeneric((await reportsApi.getDiscountReport(params)).data, meta);
      case "Loan Statement":
        return transformGeneric((await reportsApi.getLoanStatement(params)).data, meta);

      // Franchise
      case "Party Statement":
        return transformPartyStatement((await reportsApi.getPartyStatement(params)).data);
      case "Party wise Profit & Loss":
        return transformPartyProfitLoss((await reportsApi.getPartyProfitLoss(params)).data);
      case "All parties":
        return transformAllParties((await reportsApi.getAllParties()).data);
      case "Party Report By Item":
        return transformPartyReportByItem((await reportsApi.getPartyByItem(params)).data);
      case "Sale Purchase By Party":
        return transformSalePurchaseByParty((await reportsApi.getSalePurchaseByParty(params)).data);
      case "Sale Purchase By Party Group":
        return transformSalePurchaseByPartyGroup((await reportsApi.getSalePurchaseByPartyGroup(params)).data);
      case "Franchise Dues & Balances":
        return transformFranchiseDues((await reportsApi.getFranchiseReport(params)).data);
      case "Franchise Performance Summary":
        return transformFranchisePerformance((await reportsApi.getFranchiseReport(params)).data);

      default:
        return { kpiValue: "—", kpiSubText: "Report ready", rows: [] };
    }
  } catch (err: any) {
    const status = err?.response?.status || err?.status;
    const serverMessage = err?.response?.data?.error ? String(err.response.data.error) : undefined;
    let message = "Unable to load report data.";
    if (serverMessage) {
      message = serverMessage;
    } else if (status === 401) {
      message = "Your session has expired. Please sign in again.";
    } else if (status === 403) {
      message = "You do not have permission to view this report.";
    } else if (status === 404) {
      message = "Report endpoint is unavailable.";
    } else if (status === 500) {
      message = "Unable to load this report. Please try again.";
    } else if (err?.message) {
      message = String(err.message);
    }

    return {
      error: true,
      errorMessage: message,
      statusCode: status,
      kpiValue: "—",
      kpiSubText: message,
      rows: [],
    };
  }
}

// ─── Inner Reports Component (Uses useSearchParams) ───────────────────────────

function ReportsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const isFranchiseAdmin =
    String((user as any)?.role?.name || user?.role || "").toUpperCase() === "FRANCHISE_ADMIN";

  const visibleParentReports = useMemo(() => {
    if (!isFranchiseAdmin) return PARENT_REPORTS;
    return PARENT_REPORTS.map((parent) => ({
      ...parent,
      children: parent.children.filter(
        (child) => !HQ_ONLY_REPORTS.has(child.id) && !HQ_ONLY_REPORTS.has(child.label)
      ),
    })).filter((parent) => parent.children.length > 0);
  }, [isFranchiseAdmin]);

  const [mounted, setMounted] = useState(false);
  const [selectedParentId, setSelectedParentId] = useState<string>("production");
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const [selectedFinancialCategory, setSelectedFinancialCategory] = useState<string>("All");
  const [tableSearchTerm, setTableSearchTerm] = useState("");
  // Trimmed key for server requests: trailing spaces / identical text don't refetch.
  const tableSearchKey = searchParam(tableSearchTerm) ?? "";

  const [dateFilter, setDateFilter] = useState("This Month");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [reportData, setReportData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(false);

  // Party Statement: which party the statement is for. Party Statement has no
  // meaning without one, so the fetch effect below never calls the API while
  // this is empty — see "needs party" branch.
  const [selectedPartyId, setSelectedPartyId] = useState("");
  const [selectedPartyType, setSelectedPartyType] = useState("");
  const [selectedPartyName, setSelectedPartyName] = useState("");
  const [partyOptions, setPartyOptions] = useState<Array<{ id: string; name: string; phone?: string; partyType: string }>>([]);
  const [partyOptionsLoading, setPartyOptionsLoading] = useState(false);
  const [partyPickerQuery, setPartyPickerQuery] = useState("");

  // Profit Loss special subview state
  const [plViewType, setPlViewType] = useState<"vyapar" | "accounting">("vyapar");
  const [plExpanded, setPlExpanded] = useState({
    directExpenses: true,
    taxPayable: true,
    taxReceivable: true,
    indirectExpenses: true,
  });

  // Sync state from URL search params
  useEffect(() => {
    setMounted(true);
    const parentParam = searchParams.get("parent");
    const reportParam = searchParams.get("report");

    const defaultParentId =
      visibleParentReports.find((p) => p.id === "production")?.id ||
      visibleParentReports[0]?.id ||
      "production";
    let resolvedParent = defaultParentId;
    if (parentParam) {
      const foundParent = visibleParentReports.find(
        (p) => p.id.toLowerCase() === parentParam.toLowerCase()
      );
      if (foundParent) {
        resolvedParent = foundParent.id;
      }
    }

    setSelectedParentId(resolvedParent);

    const parentDef = visibleParentReports.find((p) => p.id === resolvedParent) || visibleParentReports[0];

    if (parentDef && reportParam) {
      const foundChild = parentDef.children.find(
        (c) =>
          c.id.toLowerCase() === reportParam.toLowerCase() ||
          c.label.toLowerCase() === reportParam.toLowerCase()
      );
      setSelectedChildId(foundChild ? foundChild.id : parentDef.children[0]?.id ?? null);
    } else if (parentDef) {
      setSelectedChildId((prev) => {
        // If current child belongs to this parent, preserve it; otherwise default to first child
        const exists = parentDef.children.find((c) => c.id === prev);
        return exists ? prev : parentDef.children[0]?.id ?? null;
      });
    } else {
      setSelectedChildId(null);
    }

    // Party Statement deep links (e.g. "View Statement" from Customers/Dealers pages)
    // carry the party directly in the URL.
    const partyIdParam = searchParams.get("partyId");
    const partyTypeParam = searchParams.get("partyType");
    const partyNameParam = searchParams.get("partyName");
    if (partyIdParam) setSelectedPartyId(partyIdParam);
    if (partyTypeParam) setSelectedPartyType(partyTypeParam.toUpperCase());
    if (partyNameParam) setSelectedPartyName(partyNameParam);
  }, [searchParams, visibleParentReports]);

  // Update browser URL query
  const updateUrl = useCallback(
    (parentId: string, childId: string | null) => {
      const params = new URLSearchParams();
      params.set("parent", parentId);
      if (childId) {
        params.set("report", childId);
      }
      const qs = params.toString();
      router.push(`/reports?${qs}`);
    },
    [router]
  );

  // Handle child selection
  const handleSelectChild = (childId: string) => {
    setSelectedChildId(childId);
    setTableSearchTerm("");
    setSelectedPartyId("");
    setSelectedPartyType("");
    setSelectedPartyName("");
    setPartyPickerQuery("");
    updateUrl(selectedParentId, childId);
  };

  // Handle party selection for Party Statement — pushes to the URL too so a
  // refresh, share, or the browser back button keeps the same statement open.
  const handleSelectParty = (party: { id: string; name: string; partyType: string }) => {
    setSelectedPartyId(party.id);
    setSelectedPartyType(party.partyType);
    setSelectedPartyName(party.name);
    setPartyPickerQuery("");
    const params = new URLSearchParams();
    params.set("parent", selectedParentId);
    if (selectedChildId) params.set("report", selectedChildId);
    params.set("partyId", party.id);
    params.set("partyType", party.partyType);
    params.set("partyName", party.name);
    router.push(`/reports?${params.toString()}`);
  };

  // Active Parent & Child definitions
  const activeParent = useMemo(() => {
    return visibleParentReports.find((p) => p.id === selectedParentId) || visibleParentReports[0];
  }, [visibleParentReports, selectedParentId]);

  const activeChild = useMemo(() => {
    if (!activeParent) return null;
    return (
      activeParent.children.find((c) => c.id === selectedChildId) ||
      activeParent.children[0]
    );
  }, [activeParent, selectedChildId]);

  // Filtered children for active parent
  const filteredChildren = useMemo(() => {
    if (!activeParent) return [];
    return activeParent.children.filter((child) => {
      const matchesFinancialCat =
        activeParent.id !== "financial" ||
        selectedFinancialCategory === "All" ||
        child.category === selectedFinancialCategory;
      return matchesFinancialCat;
    });
  }, [activeParent, selectedFinancialCategory]);

  const [currentPage, setCurrentPage] = useState(1);
  const lowStockRevision = useLowStockReportRefresh(activeChild?.id === 'Low Stock Summary');

  // Reset page on tab or filter change
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedChildId, dateFilter, customStartDate, customEndDate, tableSearchKey]);

  // Fetch report data when active child or date changes
  useEffect(() => {
    if (!mounted || authLoading || !activeChild) {
      setReportData(null);
      return;
    }
    if (
      isFranchiseAdmin &&
      (HQ_ONLY_REPORTS.has(activeChild.id) || HQ_ONLY_REPORTS.has(activeChild.label))
    ) {
      setReportData(null);
      return;
    }

    // Party Statement has no meaning without a party — never fire the request
    // while none is selected, and show a distinct prompt instead of an empty table.
    // Party Statement loads through its own panel (PartyStatementReport).
    if (activeChild.id === "Party Statement") {
      setLoading(false);
      setReportData({
        kpiValue: "—",
        kpiSubText: "Select a party to view the statement.",
        rows: [],
        needsParty: true,
      });
      return;
    }

    let cancelled = false;
    const { from, to } = getDateRange(dateFilter, customStartDate, customEndDate);
    setLoading(true);
    setReportData(null);
    const timeout = window.setTimeout(() => {
      fetchReport(activeChild.id, {
        startDate: from,
        endDate: to,
        search: tableSearchKey || undefined,
        page: currentPage,
        limit: 50,
        ...(activeChild.id === "Party Statement" ? { partyId: selectedPartyId, partyType: selectedPartyType } : {}),
      })
        .then((d) => {
          if (!cancelled) setReportData(d);
        })
        .catch(() => {
          if (!cancelled) setReportData(null);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [mounted, authLoading, isFranchiseAdmin, activeChild, dateFilter, customStartDate, customEndDate, tableSearchKey, currentPage, selectedPartyId, selectedPartyType, lowStockRevision]);

  // (The Party Statement party list is loaded by PartyStatementReport itself.)

  const filteredPartyOptions = useMemo(() => {
    const q = partyPickerQuery.trim().toLowerCase();
    if (!q) return partyOptions;
    return partyOptions.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.phone || "").toLowerCase().includes(q)
    );
  }, [partyOptions, partyPickerQuery]);

  const [partyPickerOpen, setPartyPickerOpen] = useState(false);
  const partyPickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!partyPickerOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (partyPickerRef.current && !partyPickerRef.current.contains(e.target as Node)) {
        setPartyPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [partyPickerOpen]);

  const currentMeta = activeChild ? REPORT_METADATA[activeChild.id] ?? DEFAULT_META : DEFAULT_META;
  const { from, to } = getDateRange(dateFilter, customStartDate, customEndDate);
  const displayRange = `${fmtDisplayDate(from)} to ${fmtDisplayDate(to)}`;

  // Filter table rows
  const filteredRows = (reportData?.rows ?? []).filter((row) =>
    Object.values(row).some((val) =>
      String(val).toLowerCase().includes(tableSearchTerm.trim().toLowerCase())
    )
  );

  // Print & CSV Export
  const handlePrint = () => {
    toast.success(`Preparing print layout for ${currentMeta.title}...`);
    window.print();
  };

  // Row-level print: isolates just the clicked record instead of reusing
  // handlePrint (which prints the whole current report view).
  const handlePrintRow = (row: Record<string, any>) => {
    const cols = currentMeta.columns;
    const rowsHtml = cols
      .map((c) => `<tr><td style="padding:6px 14px;font-weight:600;color:#475569;white-space:nowrap;">${c.label}</td><td style="padding:6px 14px;">${row[c.key] ?? "—"}</td></tr>`)
      .join("");
    const win = window.open("", "_blank", "width=480,height=640");
    if (!win) {
      toast.error("Please allow pop-ups to print");
      return;
    }
    win.document.write(`
      <html>
        <head>
          <title>${currentMeta.title} — ${row[cols[0]?.key] ?? ""}</title>
          <style>
            body { font-family: Arial, Helvetica, sans-serif; padding: 24px; color: #0f172a; }
            h2 { font-size: 16px; margin-bottom: 16px; }
            table { border-collapse: collapse; width: 100%; }
            td { border-bottom: 1px solid #e2e8f0; font-size: 13px; }
          </style>
        </head>
        <body>
          <h2>${currentMeta.title}</h2>
          <table>${rowsHtml}</table>
        </body>
      </html>
    `);
    win.document.close();
    win.focus();
    win.print();
  };

  const handleShareRow = async (row: Record<string, any>) => {
    const cols = currentMeta.columns;
    const text = [currentMeta.title, ...cols.map((c) => `${c.label}: ${row[c.key] ?? "—"}`)].join("\n");
    if (typeof navigator !== "undefined" && (navigator as any).share) {
      try {
        await (navigator as any).share({ title: currentMeta.title, text });
      } catch {
        // user cancelled the share sheet — no-op
      }
      return;
    }
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      toast.success("Details copied to clipboard");
      return;
    }
    toast.error("Sharing is not supported in this browser");
  };

  const handleExportExcel = async () => {
    if (!activeChild) return;
    // Party Statement loads through its own panel (PartyStatementReport).
    if (activeChild.id === "Party Statement") {
      toast.error("Select a party first");
      return;
    }
    const toastId = toast.loading("Generating complete Excel export...");
    try {
      const { from, to } = getDateRange(dateFilter, customStartDate, customEndDate);
      const fullData = await fetchReport(activeChild.id, {
        startDate: from,
        endDate: to,
        search: tableSearchTerm.trim() || undefined,
        limit: 10000,
        ...(activeChild.id === "Party Statement" ? { partyId: selectedPartyId, partyType: selectedPartyType } : {}),
      });
      const rowsToExport = (fullData?.rows ?? []).filter((row: any) =>
        Object.values(row).some((val) =>
          String(val).toLowerCase().includes(tableSearchTerm.trim().toLowerCase())
        )
      );
      if (rowsToExport.length === 0) {
        toast.error("No data to export", { id: toastId });
        return;
      }
      const cols = currentMeta.columns.map((c) => ({
        header: c.label,
        key: c.key,
        format: (c.key.toLowerCase() !== "tax" && !c.key.toLowerCase().includes("percent") && !c.key.toLowerCase().includes("pct") && ["amount", "total", "value", "cost", "price", "sale", "purchase", "tax", "debit", "credit", "balance", "receivable", "inflow", "outflow", "moneyin", "moneyout"].some((k) => c.key.toLowerCase().includes(k)) ? "currency" : ((isItemCategoryProfitLoss && c.key === "items") || (c.key !== "items" && ["quantity", "qty", "count", "units"].some((k) => c.key.toLowerCase().includes(k)))) ? "number" : "string") as any
      }));

      // Calculate totals if applicable
      let totalsRow: Record<string, any> | undefined = undefined;
      if (isPaymentRegister && paymentSummary) {
        totalsRow = {
          name: "Total",
          totalAmount: paymentSummary.totalAmount,
          receivableAmount: paymentSummary.receivableAmount,
          balanceAmount: paymentSummary.balanceAmount,
        };
      } else if (isItemReportByParty) {
        totalsRow = {
          partyName: "Total",
          saleQuantity: rowsToExport.reduce((sum, r) => sum + Number(r._rawSaleQty ?? r.saleQuantity ?? 0), 0),
          saleAmount: rowsToExport.reduce((sum, r) => sum + Number(r._rawSaleAmt ?? r.saleAmount ?? 0), 0),
          purchaseQuantity: rowsToExport.reduce((sum, r) => sum + Number(r._rawPurchaseQty ?? r.purchaseQuantity ?? 0), 0),
          purchaseAmount: rowsToExport.reduce((sum, r) => sum + Number(r._rawPurchaseAmt ?? r.purchaseAmount ?? 0), 0),
        };
      } else if (isItemWiseProfitLoss) {
        totalsRow = {
          itemName: "Total",
          sale: rowsToExport.reduce((sum, r) => sum + Number(r._rawSale ?? 0), 0),
          saleReturn: rowsToExport.reduce((sum, r) => sum + Number(r._rawSaleReturn ?? 0), 0),
          purchase: rowsToExport.reduce((sum, r) => sum + Number(r._rawPurchase ?? 0), 0),
          purchaseReturn: rowsToExport.reduce((sum, r) => sum + Number(r._rawPurchaseReturn ?? 0), 0),
          openingStock: rowsToExport.reduce((sum, r) => sum + Number(r._rawOpeningStock ?? 0), 0),
          closingStock: rowsToExport.reduce((sum, r) => sum + Number(r._rawClosingStock ?? 0), 0),
          taxReceivable: rowsToExport.reduce((sum, r) => sum + Number(r._rawTaxReceivable ?? 0), 0),
          taxPayable: rowsToExport.reduce((sum, r) => sum + Number(r._rawTaxPayable ?? 0), 0),
          mfgCost: rowsToExport.reduce((sum, r) => sum + Number(r._rawMfgCost ?? 0), 0),
          consumptionCost: rowsToExport.reduce((sum, r) => sum + Number(r._rawConsumptionCost ?? 0), 0),
          netProfitLoss: rowsToExport.reduce((sum, r) => sum + Number(r._rawNetProfitLoss ?? 0), 0),
        };
      } else if (isItemCategoryProfitLoss && categoryProfitSummary) {
        totalsRow = {
          category: "Total",
          items: categoryProfitSummary.totalQuantity,
          revenue: categoryProfitSummary.totalRevenue,
          cost: categoryProfitSummary.totalCost,
          profit: categoryProfitSummary.totalProfit,
          margin: `${categoryProfitSummary.overallMargin}%`,
        };
      }

      exportReportToExcel({
        filename: `${(activeChild?.label || "Report").replace(/\s+/g, "-")}_${from}_${to}.xlsx`,
        sheetName: (activeChild?.label || "Report").slice(0, 31),
        title: `${currentMeta.title || activeChild?.label || "Report"}`,
        subtitle: `${from} to ${to}`,
        columns: cols,
        data: rowsToExport,
        totals: totalsRow,
      });

      toast.success(`Excel Exported (${rowsToExport.length} records)`, { id: toastId });
    } catch {
      toast.error("Export failed", { id: toastId });
    }
  };

  const handleExportCSV = async () => {
    if (!activeChild) return;
    // Party Statement loads through its own panel (PartyStatementReport).
    if (activeChild.id === "Party Statement") {
      toast.error("Select a party first");
      return;
    }
    const toastId = toast.loading("Generating complete CSV export...");
    try {
      const { from, to } = getDateRange(dateFilter, customStartDate, customEndDate);
      const fullData = await fetchReport(activeChild.id, {
        startDate: from,
        endDate: to,
        search: tableSearchTerm.trim() || undefined,
        limit: 10000,
        ...(activeChild.id === "Party Statement" ? { partyId: selectedPartyId, partyType: selectedPartyType } : {}),
      });
      const rowsToExport = (fullData?.rows ?? []).filter((row: any) =>
        Object.values(row).some((val) =>
          String(val).toLowerCase().includes(tableSearchTerm.trim().toLowerCase())
        )
      );
      if (rowsToExport.length === 0) {
        toast.error("No data to export", { id: toastId });
        return;
      }
      const cols = currentMeta.columns;
      downloadCsv(
        `${(activeChild?.label || "report").replace(/\s+/g, "_").toLowerCase()}_${from}_${to}.csv`,
        cols.map((c) => c.label),
        rowsToExport.map((row) => cols.map((c) => row[c.key] ?? ""))
      );
      toast.success(`CSV Exported (${rowsToExport.length} records)`, { id: toastId });
    } catch {
      toast.error("Export failed", { id: toastId });
    }
  };

  const reportGroupLabel =
    (activeChild && REPORT_SUBGROUP_NAMES[activeChild.id]) ||
    (activeChild && REPORT_SUBGROUP_NAMES[activeChild.label]) ||
    activeChild?.category ||
    activeParent?.label ||
    "Transaction Reports";

  const reportTitle = currentMeta.title || activeChild?.label || "Report";

  const isPaymentRegister = activeChild?.id === "All Transactions" || activeChild?.label === "Payment Register";

  const paymentSummary = useMemo(() => {
    if (!isPaymentRegister) return null;
    const isSearching = Boolean(tableSearchTerm.trim());

    if (isSearching) {
      const totalAmount = filteredRows.reduce((s, r) => s + (Number(r.rawTotalAmount || r.rawAmount || 0)), 0);
      const receivableAmount = filteredRows.reduce((s, r) => s + (Number(r.rawPaidAmount || r.rawAmount || 0)), 0);
      const balanceAmount = filteredRows.reduce((s, r) => s + (Number(r.rawBalanceAmount ?? Math.max(0, (r.rawTotalAmount || r.rawAmount || 0) - (r.rawPaidAmount || r.rawAmount || 0)))), 0);
      return { totalAmount, receivableAmount, balanceAmount };
    }

    const totalAmount = Number(reportData?.totalAmount ?? reportData?.rows?.reduce((s, r) => s + Number(r.rawTotalAmount || r.rawAmount || 0), 0) ?? 0);
    const receivableAmount = Number(reportData?.receivableAmount ?? reportData?.totalDebit ?? reportData?.rows?.reduce((s, r) => s + Number(r.rawPaidAmount || r.rawAmount || 0), 0) ?? 0);
    const balanceAmount = Number(reportData?.balanceAmount ?? Math.max(0, totalAmount - receivableAmount));

    return { totalAmount, receivableAmount, balanceAmount };
  }, [isPaymentRegister, tableSearchTerm, filteredRows, reportData]);

  // ── Tax / GST Compliance Reports (GST Report, GST Rate Report, TDS Payable/Receivable) ──
  const isGstReport = activeChild?.id === "GST Report";
  const isGstRateReport = activeChild?.id === "GST Rate Report";
  const isTdsPayable = activeChild?.id === "TDS Payable";
  const isTdsReceivable = activeChild?.id === "TDS Receivable";
  const isItemReportByParty = activeChild?.id === "Item Report By Party";
  const isItemWiseProfitLoss = activeChild?.id === "Item Wise Profit And Loss";
  const isItemCategoryProfitLoss = activeChild?.id === "Item Category Wise Profit And Loss";

  const categoryProfitSummary = useMemo(() => {
    if (!isItemCategoryProfitLoss) return null;
    const totalRevenue = filteredRows.reduce((sum, r) => {
      const v = r._rawRevenue ?? r.revenue;
      return sum + (typeof v === "number" ? v : Number(String(v || 0).replace(/[^\d.-]/g, "")) || 0);
    }, 0);
    const totalCost = filteredRows.reduce((sum, r) => {
      const v = r._rawCost ?? r.cost;
      return sum + (typeof v === "number" ? v : Number(String(v || 0).replace(/[^\d.-]/g, "")) || 0);
    }, 0);
    const totalQuantity = filteredRows.reduce((sum, r) => {
      const v = r.items ?? r.quantity ?? 0;
      return sum + (typeof v === "number" ? v : Number(String(v || 0).replace(/[^\d.-]/g, "")) || 0);
    }, 0);
    const totalProfit = Number((totalRevenue - totalCost).toFixed(2));
    const overallMargin = totalRevenue > 0 ? Number(((totalProfit / totalRevenue) * 100).toFixed(2)) : 0;
    return {
      totalRevenue,
      totalCost,
      totalQuantity,
      totalProfit,
      overallMargin,
      categoryCount: filteredRows.length,
    };
  }, [isItemCategoryProfitLoss, filteredRows]);
  const isTaxComplianceReport = isGstReport || isGstRateReport || isTdsPayable || isTdsReceivable;

  const taxComplianceSummary = useMemo(() => {
    if (isGstReport) {
      const saleTax = filteredRows.reduce((s, r) => s + Number(r._rawSaleTax || 0), 0);
      const purchaseTax = filteredRows.reduce((s, r) => s + Number(r._rawPurchaseTax || 0), 0);
      return { saleTax, purchaseTax };
    }
    if (isGstRateReport) {
      const taxableSales = filteredRows.reduce((s, r) => s + Number(r._rawTaxableSale || 0), 0);
      const salesGst = filteredRows.reduce((s, r) => s + Number(r._rawTaxIn || 0), 0);
      const taxablePurchases = filteredRows.reduce((s, r) => s + Number(r._rawTaxablePurchase || 0), 0);
      const purchaseGst = filteredRows.reduce((s, r) => s + Number(r._rawTaxOut || 0), 0);
      return { taxableSales, salesGst, taxablePurchases, purchaseGst };
    }
    if (isTdsPayable || isTdsReceivable) {
      const tdsTotal = filteredRows.reduce((s, r) => s + Number(r._rawTdsAmount || 0), 0);
      return { tdsTotal, transactionCount: filteredRows.length };
    }
    return null;
  }, [isGstReport, isGstRateReport, isTdsPayable, isTdsReceivable, filteredRows]);

  return (
    <div className="flex flex-col min-h-screen bg-gray-50 dark:bg-background text-gray-800 dark:text-slate-100 -m-3 sm:-m-4 md:-m-6 w-[calc(100%+1.5rem)] sm:w-[calc(100%+2rem)] md:w-[calc(100%+3rem)] min-w-0 print:m-0 print:p-0 print:w-full print:max-w-none print:min-h-0 print:bg-white">
      
      {/* ── Production PDF / Print Header ── */}
      {isItemCategoryProfitLoss ? (
        <div className="hidden print:block mb-4 border-b-2 border-slate-800 pb-3">
          <div className="flex justify-between items-start">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="Kiddos Food" className="h-11 w-auto max-w-[150px] object-contain" />
              <div>
                <div className="text-base font-black text-slate-900 tracking-wider uppercase leading-none">
                  Kiddos Food
                </div>
                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mt-1">
                  Enterprise ERP • Inventory &amp; Financial Reports
                </div>
              </div>
            </div>
            <div className="text-right">
              <h1 className="text-lg font-black text-slate-900 uppercase tracking-tight m-0 p-0">
                Item Category Wise Profit &amp; Loss
              </h1>
              <div className="text-xs font-bold text-orange-600 mt-1">
                Period: {displayRange}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 font-medium">
                Generated: {new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} at {new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} • {filteredRows.length} Categories
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="hidden print:block mb-4 border-b-2 border-gray-900 pb-3">
          <div className="flex justify-between items-start">
            <div>
              <h1 className="text-xl font-bold text-gray-900 uppercase tracking-tight m-0 p-0">
                {currentMeta.title || reportTitle}
              </h1>
              <p className="text-xs font-semibold text-gray-600 mt-1 m-0 p-0">
                Kiddos Foods ERP — {reportGroupLabel}
              </p>
            </div>
            <div className="text-right text-xs text-gray-700">
              <div className="font-bold text-gray-900">Period: {displayRange}</div>
              <div className="text-[10px] text-gray-500 mt-0.5">
                Printed: {new Date().toLocaleDateString("en-IN")} • {filteredRows.length} Records
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Top Header / Breadcrumb Bar ── */}
      <div className="bg-white dark:bg-card border-b border-gray-200 dark:border-white/5 px-4 sm:px-6 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs w-full min-w-0 print:hidden">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 bg-orange-50 dark:bg-orange-500/10 text-[#f58220] rounded-lg shrink-0">
            <Receipt className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white tracking-tight truncate">
              {reportTitle}
            </h1>
            {currentMeta.subtitle && (
              <p className="text-xs text-gray-500 dark:text-slate-400 truncate">
                {currentMeta.subtitle}
              </p>
            )}
          </div>
        </div>

        {!isTaxComplianceReport && !activeChild?.id.includes("Expense") && !activeChild?.id.includes("Party") && !activeChild?.id.includes("All Parties") && !activeChild?.id.includes("Sale Purchase By Party") && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => router.push("/sales/invoices")}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-[#f58220] hover:bg-[#e0751a] text-white text-xs font-semibold rounded-lg shadow-sm transition-all shadow-orange-500/10 whitespace-nowrap"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>New Invoice</span>
            </button>
          </div>
        )}
      </div>

      <div className="p-3 sm:p-4 md:p-6 space-y-4 sm:space-y-6 max-w-7xl mx-auto w-full min-w-0 print:p-0 print:m-0 print:max-w-none print:space-y-3">

        {/* Party Statement: its own unified panel (party type / party / period / ledger). */}
        {activeChild?.id === "Party Statement" ? (
          <PartyStatementReport key={`${selectedPartyType}:${selectedPartyId}`} initialPartyId={selectedPartyId} initialPartyType={selectedPartyType} />
        ) : (
        <>
        {/* ── Top Summary / KPI Cards ── */}
        {isPaymentRegister && paymentSummary ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4 w-full min-w-0 print:grid-cols-3 print:gap-2 print:mb-3">
            {/* 1. TOTAL AMOUNT */}
            <div className="bg-white dark:bg-card p-4 sm:p-5 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-orange-500 ring-4 ring-orange-50 dark:ring-orange-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider truncate print:text-black">
                  Total Amount
                </div>
                <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-gray-900 dark:text-white mt-1 truncate print:text-base print:text-black">
                  {loading ? "..." : fmtCurrency(paymentSummary.totalAmount)}
                </div>
              </div>
            </div>

            {/* 2. RECEIVABLE AMOUNT */}
            <div className="bg-white dark:bg-card p-4 sm:p-5 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-50 dark:ring-emerald-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider truncate print:text-black">
                  Receivable Amount
                </div>
                <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-emerald-600 dark:text-emerald-400 mt-1 truncate print:text-base print:text-black">
                  {loading ? "..." : fmtCurrency(paymentSummary.receivableAmount)}
                </div>
              </div>
            </div>

            {/* 3. BALANCE AMOUNT */}
            <div className="bg-white dark:bg-card p-4 sm:p-5 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-blue-500 ring-4 ring-blue-50 dark:ring-blue-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-gray-500 dark:text-slate-400 uppercase tracking-wider truncate print:text-black">
                  Balance Amount
                </div>
                <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-blue-600 dark:text-blue-400 mt-1 truncate print:text-base print:text-black">
                  {loading ? "..." : fmtCurrency(paymentSummary.balanceAmount)}
                </div>
              </div>
            </div>
          </div>
        ) : isGstReport && taxComplianceSummary ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4 w-full min-w-0 print:grid-cols-3 print:gap-2 print:mb-3">
            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-orange-500 ring-4 ring-orange-50 dark:ring-orange-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  Total Sale Tax
                </div>
                <div className="text-xl font-bold text-gray-900 dark:text-white mt-0.5 truncate print:text-base print:text-black">
                  {loading ? "..." : fmtCurrency((taxComplianceSummary as any).saleTax ?? 0, { decimals: 2 })}
                </div>
              </div>
            </div>
            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-50 dark:ring-emerald-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  Total Purchase / Expense Tax
                </div>
                <div className="text-xl font-bold text-gray-900 dark:text-white mt-0.5 truncate print:text-base print:text-black">
                  {loading ? "..." : fmtCurrency((taxComplianceSummary as any).purchaseTax ?? 0, { decimals: 2 })}
                </div>
              </div>
            </div>
            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-blue-500 ring-4 ring-blue-50 dark:ring-blue-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  Current Period
                </div>
                <div className="text-sm font-semibold text-gray-700 dark:text-slate-200 mt-0.5 truncate print:text-xs print:text-black">
                  {displayRange}
                </div>
              </div>
            </div>
          </div>
        ) : isGstRateReport && taxComplianceSummary ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-4 w-full min-w-0 print:grid-cols-4 print:gap-2 print:mb-3">
            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-orange-500 ring-4 ring-orange-50 dark:ring-orange-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  Taxable Sales
                </div>
                <div className="text-lg font-bold text-gray-900 dark:text-white mt-0.5 truncate print:text-base print:text-black">
                  {loading ? "..." : fmtCurrency((taxComplianceSummary as any).taxableSales ?? 0, { decimals: 2 })}
                </div>
              </div>
            </div>
            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-50 dark:ring-emerald-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  Sales GST
                </div>
                <div className="text-lg font-bold text-gray-900 dark:text-white mt-0.5 truncate print:text-base print:text-black">
                  {loading ? "..." : fmtCurrency((taxComplianceSummary as any).salesGst ?? 0, { decimals: 2 })}
                </div>
              </div>
            </div>
            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-blue-500 ring-4 ring-blue-50 dark:ring-blue-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  Taxable Purchases
                </div>
                <div className="text-lg font-bold text-gray-900 dark:text-white mt-0.5 truncate print:text-base print:text-black">
                  {loading ? "..." : fmtCurrency((taxComplianceSummary as any).taxablePurchases ?? 0, { decimals: 2 })}
                </div>
              </div>
            </div>
            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-rose-500 ring-4 ring-rose-50 dark:ring-rose-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  Purchase GST
                </div>
                <div className="text-lg font-bold text-gray-900 dark:text-white mt-0.5 truncate print:text-base print:text-black">
                  {loading ? "..." : fmtCurrency((taxComplianceSummary as any).purchaseGst ?? 0, { decimals: 2 })}
                </div>
              </div>
            </div>
          </div>
        ) : (isTdsPayable || isTdsReceivable) && taxComplianceSummary ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-4 w-full min-w-0 print:grid-cols-4 print:gap-2 print:mb-3">
            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-orange-500 ring-4 ring-orange-50 dark:ring-orange-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  {isTdsPayable ? "Total TDS Payable" : "Total TDS Receivable"}
                </div>
                <div className="text-lg font-bold text-gray-900 dark:text-white mt-0.5 truncate print:text-base print:text-black">
                  {loading ? "..." : fmtCurrency((taxComplianceSummary as any).tdsTotal ?? 0, { decimals: 2 })}
                </div>
              </div>
            </div>
            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-50 dark:ring-emerald-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  {isTdsPayable ? "TDS Deducted" : "TDS Deducted by Customers"}
                </div>
                <div className="text-lg font-bold text-gray-900 dark:text-white mt-0.5 truncate print:text-base print:text-black">
                  {loading ? "..." : fmtCurrency((taxComplianceSummary as any).tdsTotal ?? 0, { decimals: 2 })}
                </div>
              </div>
            </div>
            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-blue-500 ring-4 ring-blue-50 dark:ring-blue-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  Transactions
                </div>
                <div className="text-lg font-bold text-gray-900 dark:text-white mt-0.5 truncate print:text-base print:text-black">
                  {loading ? "..." : (taxComplianceSummary as any).transactionCount ?? 0}
                </div>
              </div>
            </div>
            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-purple-500 ring-4 ring-purple-50 dark:ring-purple-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  Current Period
                </div>
                <div className="text-sm font-semibold text-gray-700 dark:text-slate-200 mt-0.5 truncate print:text-xs print:text-black">
                  {displayRange}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            {isItemCategoryProfitLoss && categoryProfitSummary && (
              <div className="hidden print:grid grid-cols-4 gap-2 mb-3 border border-slate-300 rounded-lg p-2.5 bg-slate-50">
                <div className="border-r border-slate-300 pr-2">
                  <div className="text-[8.5pt] font-bold text-slate-500 uppercase tracking-wider">Total Revenue</div>
                  <div className="text-[11pt] font-black text-slate-900 font-mono mt-0.5">{fmtCurrency(categoryProfitSummary.totalRevenue)}</div>
                </div>
                <div className="border-r border-slate-300 pr-2 pl-1">
                  <div className="text-[8.5pt] font-bold text-slate-500 uppercase tracking-wider">Total Cost</div>
                  <div className="text-[11pt] font-black text-slate-900 font-mono mt-0.5">{fmtCurrency(categoryProfitSummary.totalCost)}</div>
                </div>
                <div className="border-r border-slate-300 pr-2 pl-1">
                  <div className="text-[8.5pt] font-bold text-slate-500 uppercase tracking-wider">Net Profit</div>
                  <div className={`text-[11pt] font-black font-mono mt-0.5 ${categoryProfitSummary.totalProfit >= 0 ? "text-slate-900" : "text-rose-600"}`}>
                    {fmtCurrency(categoryProfitSummary.totalProfit)}
                  </div>
                </div>
                <div className="pl-1">
                  <div className="text-[8.5pt] font-bold text-slate-500 uppercase tracking-wider">Overall Margin</div>
                  <div className="text-[11pt] font-black text-slate-900 font-mono mt-0.5">{categoryProfitSummary.overallMargin}%</div>
                </div>
              </div>
            )}
            <div className={clsx("grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5 sm:gap-4 w-full min-w-0 print:gap-2 print:mb-3", isItemCategoryProfitLoss ? "print:hidden" : "print:grid-cols-3")}>
            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-orange-500 ring-4 ring-orange-50 dark:ring-orange-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  {currentMeta.kpiLabel}
                </div>
                <div className="text-xl font-bold text-gray-900 dark:text-white mt-0.5 truncate print:text-base print:text-black">
                  {loading ? "..." : activeChild?.id === 'Low Stock Summary' ? filteredRows.length + ' Items' : reportData?.kpiValue || "0"}
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-50 dark:ring-emerald-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  Summary Details
                </div>
                <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5 truncate print:text-xs print:text-black">
                  {loading ? 'Calculating...' : activeChild?.id === 'Low Stock Summary' ? lowStockReportCounts(filteredRows as any).lowStock + ' Low Stock · ' + lowStockReportCounts(filteredRows as any).outOfStock + ' Out of Stock' : reportData?.kpiSubText || 'All records captured'}
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-card p-4 rounded-xl border border-gray-200 dark:border-white/5 shadow-2xs flex items-center gap-3.5 min-w-0 sm:col-span-2 md:col-span-1 print:border-gray-300 print:shadow-none print:p-2.5">
              <div className="w-2.5 h-2.5 rounded-full bg-blue-500 ring-4 ring-blue-50 dark:ring-blue-500/20 shrink-0 print:hidden" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-gray-400 dark:text-slate-400 uppercase tracking-wider truncate print:text-black print:font-bold">
                  Current Period
                </div>
                <div className="text-sm font-semibold text-gray-700 dark:text-slate-200 mt-0.5 truncate print:text-xs print:text-black">
                  {displayRange}
                </div>
              </div>
            </div>
          </div>
          </>
        )}

        {/* ── Party Picker (Party Statement only) ── */}
        {activeChild?.id === "Party Statement" && (
          <div ref={partyPickerRef} className="relative w-full max-w-md print:hidden">
            <button
              type="button"
              onClick={() => setPartyPickerOpen((v) => !v)}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-left outline-none focus:border-[#f58220] cursor-pointer"
            >
              <User className="h-4 w-4 text-gray-400 dark:text-slate-500 shrink-0" />
              {selectedPartyId ? (
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-semibold text-gray-900 dark:text-white">{selectedPartyName || "Selected party"}</span>
                  <span className="ml-2 text-[11px] font-medium text-gray-400 dark:text-slate-500 uppercase tracking-wide">{selectedPartyType}</span>
                </span>
              ) : (
                <span className="flex-1 text-gray-400 dark:text-slate-500">Search / Select Party…</span>
              )}
              <ChevronDown size={14} className="text-gray-400 dark:text-slate-500 shrink-0" />
            </button>

            {partyPickerOpen && (
              <div className="absolute z-20 mt-1.5 w-full bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-lg shadow-xl overflow-hidden">
                <div className="p-2 border-b border-gray-100 dark:border-white/5">
                  <input aria-label="Search customers, dealers, vendors"
                    autoFocus
                    type="text"
                    placeholder="Search customers, dealers, vendors…"
                    value={partyPickerQuery}
                    onChange={(e) => setPartyPickerQuery(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-md text-sm text-gray-900 dark:text-white outline-none focus:border-[#f58220]"
                  />
                </div>
                <div className="max-h-64 overflow-y-auto">
                  {partyOptionsLoading ? (
                    <div className="px-3.5 py-3 text-xs text-gray-400 dark:text-slate-500">Loading parties…</div>
                  ) : filteredPartyOptions.length === 0 ? (
                    <div className="px-3.5 py-3 text-xs text-gray-400 dark:text-slate-500">No matching parties.</div>
                  ) : (
                    filteredPartyOptions.map((p) => (
                      <button
                        key={`${p.partyType}-${p.id}`}
                        type="button"
                        onClick={() => {
                          handleSelectParty(p);
                          setPartyPickerOpen(false);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
                      >
                        <span className="min-w-0 truncate text-gray-900 dark:text-white">{p.name}</span>
                        <span className="shrink-0 text-[10px] font-semibold text-gray-400 dark:text-slate-500 uppercase tracking-wide">{p.partyType}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Filters Row ── */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full min-w-0 print:hidden">
          {/* Search */}
          <div className="relative flex-1 min-w-[160px] xs:min-w-[200px] max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-slate-500" />
            <input aria-label="Search in table"
              type="text"
              placeholder="Search in table..."
              value={tableSearchTerm}
              onChange={(e) => setTableSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-slate-500 outline-none focus:border-[#f58220]"
            />
            {tableSearchTerm && (
              <X 
                size={14} 
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer hover:text-slate-600 dark:hover:text-slate-200 transition-colors" 
                onClick={() => setTableSearchTerm("")} 
              />
            )}
          </div>

          {/* Date Preset Filter */}
          <div className="relative shrink-0">
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="appearance-none pl-3 pr-8 py-2 bg-white dark:bg-[#13151f] border border-gray-200 dark:border-white/10 rounded-lg text-sm font-medium text-gray-700 dark:text-slate-200 outline-none cursor-pointer focus:border-[#f58220]"
            >
              <option value="Today" className="dark:bg-card">Today</option>
              <option value="Yesterday" className="dark:bg-card">Yesterday</option>
              <option value="This Week" className="dark:bg-card">This Week</option>
              <option value="This Month" className="dark:bg-card">This Month</option>
              <option value="Last Month" className="dark:bg-card">Last Month</option>
              <option value="This Quarter" className="dark:bg-card">This Quarter</option>
              <option value="This Year" className="dark:bg-card">This Year</option>
              <option value="Custom" className="dark:bg-card">Custom Date Range</option>
            </select>
            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500 pointer-events-none" />
          </div>

          {/* Custom Date Pickers */}
          {dateFilter === "Custom" && (
            <div className="flex items-center gap-2 border border-gray-200 dark:border-white/10 rounded-lg px-3 py-1.5 bg-white dark:bg-[#13151f] text-sm shrink-0">
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="text-xs text-gray-700 dark:text-white outline-none bg-transparent"
              />
              <span className="text-gray-400 dark:text-slate-500 text-xs">to</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="text-xs text-gray-700 dark:text-white outline-none bg-transparent"
              />
            </div>
          )}

          <div className="flex-1 hidden sm:block" />

          {/* Print, Excel & Refresh */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleExportExcel}
              className="flex items-center gap-1.5 px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg text-xs font-semibold text-gray-700 dark:text-slate-200 bg-white dark:bg-card hover:bg-gray-50 dark:hover:bg-white/5 transition-colors shadow-2xs cursor-pointer"
              title="Export to Excel"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Excel Report</span>
            </button>

            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-2 border border-gray-200 dark:border-white/10 rounded-lg text-xs font-semibold text-gray-700 dark:text-slate-200 bg-white dark:bg-card hover:bg-gray-50 dark:hover:bg-white/5 transition-colors shadow-2xs cursor-pointer"
              title="Print"
            >
              <Printer className="h-4 w-4 text-gray-500 dark:text-slate-400" />
              <span>Print</span>
            </button>

            <button
              onClick={() => {
                const { from, to } = getDateRange(dateFilter, customStartDate, customEndDate);
                if (activeChild && !(activeChild.id === "Party Statement" && !selectedPartyId)) {
                  setLoading(true);
                  fetchReport(activeChild.id, {
                    startDate: from,
                    endDate: to,
                    search: tableSearchTerm.trim() || undefined,
                    page: currentPage,
                    limit: 50,
                    ...(activeChild.id === "Party Statement" ? { partyId: selectedPartyId, partyType: selectedPartyType } : {}),
                  })
                    .then((d) => setReportData(d))
                    .finally(() => setLoading(false));
                }
              }}
              className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-slate-200 hover:bg-gray-100 dark:hover:bg-white/5 rounded-lg transition-colors"
              title="Refresh"
            >
              <RefreshCw className={clsx("h-4 w-4", loading && "animate-spin text-orange-500")} />
            </button>
          </div>
        </div>

        {/* ── Unified Clean Data Table ── */}
        <div className="bg-white dark:bg-card rounded-xl border border-gray-200 dark:border-white/5 overflow-hidden shadow-2xs w-full min-w-0 print:border-none print:shadow-none print:rounded-none">
          <div className="px-4 sm:px-5 py-3.5 border-b border-gray-100 dark:border-white/5 flex items-center justify-between bg-gray-50/50 dark:bg-white/[0.02] print:hidden">
            <span className="text-xs font-bold text-gray-600 dark:text-slate-300 uppercase tracking-wider truncate">
              {currentMeta.tableTitle}
            </span>
            <span className="text-xs font-medium text-gray-400 dark:text-slate-500 shrink-0 ml-2">
              {filteredRows.length} entries
            </span>
          </div>

          <div className="overflow-x-auto custom-scrollbar w-full max-w-full print:overflow-visible">
            {loading ? (
              <div className="py-16 flex justify-center items-center">
                <RefreshCw className="h-6 w-6 animate-spin text-[#f58220]" />
              </div>
            ) : (
              <table className="w-full text-left min-w-[720px] print:min-w-0 print:w-full print:text-[9pt]">
                <thead>
                  <tr className="bg-gray-50/80 dark:bg-white/[0.02] text-gray-500 dark:text-slate-400 text-[11px] font-bold border-b border-gray-200 dark:border-white/5 uppercase tracking-wider print:bg-slate-100 print:text-black">
                    {currentMeta.columns.map((col, idx) => {
                      const isNumericCol = ["amount", "total", "value", "cost", "price", "sale", "purchase", "tax", "debit", "credit", "balance", "receivable", "inflow", "outflow", "moneyin", "moneyout", "quantity", "qty", "count", "margin"].some(k => col.key.toLowerCase().includes(k)) || (isItemCategoryProfitLoss && col.key === "items");
                      return (
                        <th
                          key={idx}
                          className={clsx(
                            "px-4 sm:px-5 py-3.5 font-bold text-gray-500 dark:text-slate-400 whitespace-nowrap print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300",
                            isNumericCol ? "text-right" : "text-left"
                          )}
                        >
                          {col.label}
                        </th>
                      );
                    })}
                    {!isTaxComplianceReport && !isItemReportByParty && !isItemWiseProfitLoss && (
                      <th className="px-4 sm:px-5 py-3.5 text-right font-bold text-gray-500 dark:text-slate-400 whitespace-nowrap print:hidden">
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-white/5 text-xs font-medium print:divide-slate-300">
                  {filteredRows.length > 0 ? (
                    <>
                      {filteredRows.map((row, rowIdx) => (
                        <tr
                          key={rowIdx}
                          className="hover:bg-orange-50/20 dark:hover:bg-orange-500/5 transition-colors print:hover:bg-transparent"
                        >
                          {currentMeta.columns.map((col, colIdx) => {
                            const isNumericCol = ["amount", "total", "value", "cost", "price", "sale", "purchase", "tax", "debit", "credit", "balance", "receivable", "inflow", "outflow", "moneyin", "moneyout", "quantity", "qty", "count", "margin"].some(k => col.key.toLowerCase().includes(k)) || (isItemCategoryProfitLoss && col.key === "items");
                            return (
                              <td
                                key={colIdx}
                                className={clsx(
                                  "px-5 py-3.5 text-gray-700 dark:text-slate-200 print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300",
                                  isNumericCol ? "text-right" : "text-left"
                                )}
                              >
                                {col.key === "status" || col.key === "result" ? (
                                  <span
                                    className={clsx(
                                      "inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide print:border-none print:px-0 print:py-0 print:text-black",
                                      String(row[col.key]).toUpperCase().includes("APPROV") || String(row[col.key]).toUpperCase() === "COMPLETED" || String(row[col.key]).toUpperCase() === "PAID"
                                        ? "bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20"
                                        : String(row[col.key]).toUpperCase().includes("PROGRESS") || String(row[col.key]).toUpperCase() === "PARTIAL"
                                          ? "bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20"
                                          : String(row[col.key]).toUpperCase().includes("REJECT") || String(row[col.key]).toUpperCase() === "CANCELLED" || String(row[col.key]) === "Out of Stock"
                                            ? "bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/20"
                                            : "bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/20"
                                    )}
                                  >
                                    {row[col.key]}
                                  </span>
                                ) : col.key === "netProfitLoss" ? (
                                  <span className={clsx("font-mono font-bold print:text-black", (row._rawNetProfitLoss ?? 0) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                                    {row[col.key] ?? "—"}
                                  </span>
                                ) : col.key === "totalAmount" ? (
                                  <span className="font-mono font-semibold text-gray-900 dark:text-white print:text-black">
                                    {row[col.key] ?? "—"}
                                  </span>
                                ) : col.key === "sale" || col.key === "saleAmount" ? (
                                  <span className="font-mono font-semibold text-gray-900 dark:text-white print:text-black">
                                    {row[col.key] ?? "—"}
                                  </span>
                                ) : col.key === "purchase" || col.key === "purchaseAmount" ? (
                                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 print:text-black">
                                    {row[col.key] ?? "—"}
                                  </span>
                                ) : col.key === "saleReturn" || col.key === "purchaseReturn" ? (
                                  <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 print:text-black">
                                    {row[col.key] ?? "—"}
                                  </span>
                                ) : col.key === "taxPayable" || col.key === "taxReceivable" ? (
                                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 print:text-black">
                                    {row[col.key] ?? "—"}
                                  </span>
                                ) : col.key === "mfgCost" || col.key === "consumptionCost" ? (
                                  <span className="font-mono font-semibold text-purple-600 dark:text-purple-400 print:text-black">
                                    {row[col.key] ?? "—"}
                                  </span>
                                ) : col.key === "saleQuantity" || col.key === "purchaseQuantity" ? (
                                  <span className="font-mono font-semibold text-gray-900 dark:text-white print:text-black">
                                    {row[col.key] ?? "0"}
                                  </span>
                                ) : col.key === "quantityIn" ? (
                                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 print:text-black">
                                    {row[col.key] ?? "—"}
                                  </span>
                                ) : col.key === "quantityOut" ? (
                                  <span className="font-mono font-semibold text-rose-600 dark:text-rose-400 print:text-black">
                                    {row[col.key] ?? "—"}
                                  </span>
                                ) : col.key === "balance" ? (
                                  <span className="font-mono font-semibold text-gray-900 dark:text-white print:text-black">
                                    {row[col.key] ?? "—"}
                                  </span>
                                ) : col.key === "receivableAmount" ? (
                                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 print:text-black">
                                    {row[col.key] ?? "—"}
                                  </span>
                                ) : col.key === "balanceAmount" ? (
                                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 print:text-black">
                                    {row[col.key] ?? "—"}
                                  </span>
                                 ) : col.key === "category" ? (
                                   <span className="font-semibold text-gray-900 dark:text-white tracking-tight">
                                     {formatCategory(row[col.key])}
                                   </span>
                                ) : isItemCategoryProfitLoss && col.key === "items" ? (
                                  <span className="font-mono font-semibold text-gray-900 dark:text-white print:text-black">
                                    {row[col.key] !== undefined && row[col.key] !== null && row[col.key] !== "—" ? row[col.key] : (row.quantity ?? 0)}
                                  </span>
                                ) : col.key === "items" ? (
                                   <div
                                     className="max-w-[280px] sm:max-w-xs md:max-w-md print:max-w-none text-xs text-gray-700 dark:text-slate-300 print:text-black leading-relaxed font-normal whitespace-normal break-words"
                                     title={typeof row[col.key] === "string" && row[col.key] !== "—" ? row[col.key] : undefined}
                                   >
                                     {row[col.key] && row[col.key] !== "—" ? (
                                       <span className="line-clamp-2 print:line-clamp-none hover:line-clamp-none transition-all duration-150 cursor-default">
                                         {row[col.key]}
                                       </span>
                                     ) : (
                                       <span className="text-gray-400 dark:text-slate-500">—</span>
                                     )}
                                   </div>
                                 ) : (
                                   row[col.key] ?? "—"
                                 )}
                              </td>
                            );
                          })}
                          {!isTaxComplianceReport && !isItemReportByParty && !isItemWiseProfitLoss && (
                            <td className="px-5 py-3.5 text-right print:hidden">
                              <button
                                onClick={() => handlePrintRow(row)}
                                className="p-1.5 text-gray-400 hover:text-gray-700 dark:hover:text-slate-200 hover:bg-gray-100 dark:hover:bg-white/5 rounded-lg transition-colors inline-flex items-center"
                                title="Print Single Record"
                              >
                                <Printer className="h-4 w-4" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                      {isGstReport && taxComplianceSummary && (
                        <tr className="bg-gray-50/80 dark:bg-white/[0.03] font-bold border-t-2 border-gray-200 dark:border-white/10 print:bg-slate-100">
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-left">Total</td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency((taxComplianceSummary as any).saleTax ?? 0, { decimals: 2 })}
                          </td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency((taxComplianceSummary as any).purchaseTax ?? 0, { decimals: 2 })}
                          </td>
                        </tr>
                      )}
                      {isGstRateReport && taxComplianceSummary && (
                        <tr className="bg-gray-50/80 dark:bg-white/[0.03] font-bold border-t-2 border-gray-200 dark:border-white/10 print:bg-slate-100">
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-left" colSpan={2}>Total</td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency((taxComplianceSummary as any).taxableSales ?? 0, { decimals: 2 })}
                          </td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency((taxComplianceSummary as any).salesGst ?? 0, { decimals: 2 })}
                          </td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency((taxComplianceSummary as any).taxablePurchases ?? 0, { decimals: 2 })}
                          </td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency((taxComplianceSummary as any).purchaseGst ?? 0, { decimals: 2 })}
                          </td>
                        </tr>
                      )}
                      {isItemReportByParty && filteredRows.length > 0 && (
                        <tr className="bg-gray-50/80 dark:bg-white/[0.03] font-bold border-t-2 border-gray-200 dark:border-white/10 print:bg-slate-100">
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-left" colSpan={2}>Total</td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {filteredRows.reduce((sum, r) => sum + Number(r._rawSaleQty ?? r.saleQuantity ?? 0), 0)}
                          </td>
                          <td className="px-5 py-3.5 text-orange-600 dark:text-orange-400 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency(filteredRows.reduce((sum, r) => sum + Number(r._rawSaleAmt ?? 0), 0))}
                          </td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {filteredRows.reduce((sum, r) => sum + Number(r._rawPurchaseQty ?? r.purchaseQuantity ?? 0), 0)}
                          </td>
                          <td className="px-5 py-3.5 text-emerald-600 dark:text-emerald-400 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency(filteredRows.reduce((sum, r) => sum + Number(r._rawPurchaseAmt ?? 0), 0))}
                          </td>
                        </tr>
                      )}
                      {isItemCategoryProfitLoss && categoryProfitSummary && filteredRows.length > 0 && (
                        <tr className="bg-gray-50/80 dark:bg-white/[0.03] font-bold border-t-2 border-gray-300 dark:border-white/10 print:bg-slate-100 print:border-t-2 print:border-slate-400 text-xs print:text-[9pt]">
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white uppercase print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-left font-black">
                            Total
                          </td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right font-black">
                            {categoryProfitSummary.totalQuantity}
                          </td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right font-black">
                            {fmtCurrency(categoryProfitSummary.totalRevenue)}
                          </td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right font-black">
                            {fmtCurrency(categoryProfitSummary.totalCost)}
                          </td>
                          <td className={`px-5 py-3.5 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right font-black ${categoryProfitSummary.totalProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600"}`}>
                            {fmtCurrency(categoryProfitSummary.totalProfit)}
                          </td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right font-black">
                            {categoryProfitSummary.overallMargin}%
                          </td>
                          {!isTaxComplianceReport && !isItemReportByParty && !isItemWiseProfitLoss && (
                            <td className="print:hidden"></td>
                          )}
                        </tr>
                      )}
                      {isItemWiseProfitLoss && filteredRows.length > 0 && (
                        <tr className="bg-gray-50/80 dark:bg-white/[0.03] font-bold border-t-2 border-gray-200 dark:border-white/10 text-xs print:bg-slate-100">
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-left">Total</td>
                          <td className="px-5 py-3.5 text-gray-900 dark:text-white font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency(filteredRows.reduce((s, r) => s + Number(r._rawSale || 0), 0))}
                          </td>
                          <td className="px-5 py-3.5 text-amber-600 dark:text-amber-400 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency(filteredRows.reduce((s, r) => s + Number(r._rawSaleReturn || 0), 0))}
                          </td>
                          <td className="px-5 py-3.5 text-emerald-600 dark:text-emerald-400 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency(filteredRows.reduce((s, r) => s + Number(r._rawPurchase || 0), 0))}
                          </td>
                          <td className="px-5 py-3.5 text-amber-600 dark:text-amber-400 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency(filteredRows.reduce((s, r) => s + Number(r._rawPurchaseReturn || 0), 0))}
                          </td>
                          <td className="px-5 py-3.5 text-gray-700 dark:text-slate-300 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency(filteredRows.reduce((s, r) => s + Number(r._rawOpeningStock || 0), 0))}
                          </td>
                          <td className="px-5 py-3.5 text-gray-700 dark:text-slate-300 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency(filteredRows.reduce((s, r) => s + Number(r._rawClosingStock || 0), 0))}
                          </td>
                          <td className="px-5 py-3.5 text-blue-600 dark:text-blue-400 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency(filteredRows.reduce((s, r) => s + Number(r._rawTaxReceivable || 0), 0))}
                          </td>
                          <td className="px-5 py-3.5 text-blue-600 dark:text-blue-400 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency(filteredRows.reduce((s, r) => s + Number(r._rawTaxPayable || 0), 0))}
                          </td>
                          <td className="px-5 py-3.5 text-purple-600 dark:text-purple-400 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency(filteredRows.reduce((s, r) => s + Number(r._rawMfgCost || 0), 0))}
                          </td>
                          <td className="px-5 py-3.5 text-purple-600 dark:text-purple-400 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {fmtCurrency(filteredRows.reduce((s, r) => s + Number(r._rawConsumptionCost || 0), 0))}
                          </td>
                          <td className="px-5 py-3.5 font-mono print:text-black print:px-2.5 print:py-2 print:border print:border-slate-300 text-right">
                            {(() => {
                              const netTotal = filteredRows.reduce((s, r) => s + Number(r._rawNetProfitLoss || 0), 0);
                              return (
                                <span className={netTotal >= 0 ? "text-emerald-600 dark:text-emerald-400 font-bold print:text-black" : "text-rose-600 dark:text-rose-400 font-bold print:text-black"}>
                                  {fmtCurrency(netTotal)}
                                </span>
                              );
                            })()}
                          </td>
                        </tr>
                      )}
                    </>
                  ) : (
                    <tr>
                      <td
                        colSpan={currentMeta.columns.length + (isTaxComplianceReport || isItemReportByParty || isItemWiseProfitLoss ? 0 : 1)}
                        className={clsx(
                          "px-5 py-16 text-center text-xs",
                          reportData?.error ? "text-rose-500 dark:text-rose-400 font-medium" : "text-gray-400 dark:text-slate-500"
                        )}
                      >
                        {reportData?.error
                          ? reportData.errorMessage || "Unable to load this report. Please try again."
                          : reportData?.needsParty
                            ? "Select a party to view the statement."
                            : tableSearchTerm
                              ? `No entries match "${tableSearchTerm}".`
                              : (isTdsPayable || isTdsReceivable)
                                ? "No TDS transactions found for the selected period."
                                : activeChild?.id === "Party Statement"
                                  ? `No transactions found for this party from ${fmtDisplayDate(from)} to ${fmtDisplayDate(to)}.`
                                  : "No data records found for the selected period."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
            {reportData?.pagination && reportData.pagination.totalPages > 1 && (
              <div className="flex items-center justify-between px-6 py-4 border-t border-gray-200 dark:border-white/5 bg-gray-50/50 dark:bg-white/[0.01] print:hidden">
                <div className="text-xs text-gray-500 dark:text-slate-400 font-medium">
                  Showing {((currentPage - 1) * (reportData.pagination.limit || 50)) + 1} to {Math.min(currentPage * (reportData.pagination.limit || 50), reportData.pagination.totalCount)} of {reportData.pagination.totalCount} entries
                </div>
                <div className="flex items-center gap-2">
                  <button
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition"
                  >
                    Previous
                  </button>
                  <span className="text-xs font-semibold text-gray-700 dark:text-slate-300 px-2">
                    Page {currentPage} of {reportData.pagination.totalPages}
                  </span>
                  <button
                    disabled={currentPage >= (reportData.pagination?.totalPages || 1)}
                    onClick={() => setCurrentPage((p) => Math.min(reportData.pagination?.totalPages || 1, p + 1))}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
        {/* ── Print-only Footer for Item Category Wise Profit & Loss ── */}
        {isItemCategoryProfitLoss && (
          <div className="hidden print:flex justify-between items-center mt-6 pt-3 border-t border-slate-300 text-[8pt] text-slate-500 font-medium">
            <div>
              Kiddos Food ERP • Item Category Wise Profit &amp; Loss Report • Confidential Business Telemetry
            </div>
            <div className="text-right">
              Printed on {new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
            </div>
          </div>
        )}

        {isItemCategoryProfitLoss && (
          <style dangerouslySetInnerHTML={{ __html: `
            @media print {
              @page {
                size: A4 portrait;
                margin: 10mm 10mm 10mm 10mm;
              }
              body {
                background: #ffffff !important;
                color: #0f172a !important;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              aside, header, nav, button, input, select, .print\\:hidden {
                display: none !important;
              }
              table {
                width: 100% !important;
                border-collapse: collapse !important;
                font-size: 8.5pt !important;
              }
              thead {
                display: table-header-group !important;
              }
              tr {
                page-break-inside: avoid !important;
              }
              th {
                background-color: #f1f5f9 !important;
                color: #0f172a !important;
                border: 1px solid #cbd5e1 !important;
                font-weight: 700 !important;
                padding: 6px 8px !important;
              }
              td {
                border: 1px solid #cbd5e1 !important;
                padding: 5px 8px !important;
                color: #0f172a !important;
              }
            }
          `}} />
        )}
          </div>
        </div>
        </>
        )}
      </div>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-gray-50 dark:bg-background">
          <RefreshCw className="h-6 w-6 animate-spin text-[#f58220]" />
        </div>
      }
    >
      <ScopedReports />
    </Suspense>
  );
}

const GST_REPORTS = ["GST Report", "GST Rate Report"];
const REGISTERS = ["Sale", "Purchase"];
/** Management reports the server can draw for one branch. */
const BRANCH_REPORTS = [
  "Day book", "All Transactions", "Bill Wise Profit", "Party Statement", "Party wise Profit & Loss", "All parties",
  "Party Report By Item", "Sale Purchase By Party", "Sale Purchase By Party Group",
];

function ScopedReports() {
  const report = useSearchParams().get("report") || "";
  const kind = GST_REPORTS.includes(report) ? "gst" : REGISTERS.includes(report) ? "registers" : BRANCH_REPORTS.includes(report) ? "reports" : null;
  return kind ? <BranchScope key={kind} kind={kind}><ReportsContent /></BranchScope> : <ReportsContent />;
}
