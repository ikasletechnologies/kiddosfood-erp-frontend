import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  AlertTriangle,
  Users,
  FileText,
  Settings,
  ClipboardList,
  Building2,
  Warehouse,
  Factory,
  ChefHat,
  Store,
  Layers,
  Landmark,
  Truck,
  TrendingUp,
  PackageCheck,
  CreditCard,
  Undo2,
  Clock,
  User,
  Receipt,
  FileClock,
  Wallet,
  FilePlus2,
  Barcode,
  MapPin,
  FileCheck2,
  Tags,
  BarChart3,
  MessagesSquare,
  Globe,
} from "lucide-react";
import { PRODUCTION_FEATURES } from "./production-features";

export interface MenuItem {
  icon: any;
  label: string;
  href: string;
  roles: string[];
  isNew?: boolean;
  isHot?: boolean;
  isComingSoon?: boolean;
  // Live count shown next to the label (rendered by Sidebar).
  badge?: "chat" | "website-orders" | "franchise-requests" | "franchise-orders";
  children?: {
    label: string;
    href: string;
    isNew?: boolean;
  }[];
  // Optional third level (used by Reports): Reports > category > report.
  // When present the sidebar renders these groups; `children` still holds
  // the same links flattened, so title lookup and other consumers that read
  // `children` keep working unchanged.
  groups?: {
    icon: any;
    label: string;
    children: { label: string; href: string; isNew?: boolean }[];
  }[];
}

export interface MenuSection {
  title: string;
  emoji?: string;
  items: MenuItem[];
}

const SUPER_ONLY = ["SUPER_ADMIN"];
const FRANCHISE_ONLY = ["FRANCHISE_ADMIN"];
const ALL_ROLES = ["SUPER_ADMIN", "FRANCHISE_ADMIN"];

// Deep-links into the existing generic report catalog (src/app/reports/page.tsx),
// which already supports selecting a specific child report via ?report=<id>.
// Built with URLSearchParams (not encodeURIComponent) so the query-string
// encoding matches what Sidebar.tsx's active-route check compares against at
// runtime (searchParams.toString() also uses URLSearchParams serialization,
// e.g. space -> "+") — any other encoding would silently break active
// highlighting for report ids containing spaces.
const reportLink = (parent: string, report: string) =>
  `/reports?${new URLSearchParams({ parent, report }).toString()}`;

// Single source of truth for every "REPORTS" subgroup. Each entry becomes one
// collapsible MenuItem (icon + label + children) inside the REPORTS section
// below — add a new report to an existing group, or a whole new group, here
// rather than hand-editing the section's items array.
const REPORT_GROUPS: { icon: any; label: string; items: { label: string; href: string }[] }[] = [
  {
    icon: Landmark,
    label: "Transaction Reports",
    items: [
      { label: "Sale", href: reportLink("financial", "Sale") },
      { label: "Purchase", href: reportLink("financial", "Purchase") },
      { label: "Day Book", href: "/accounting/day-book" },
      { label: "Payment Register", href: reportLink("financial", "All Transactions") },
      { label: "Profit & Loss", href: "/accounting/profit-loss" },
      { label: "Bill Wise Profit", href: reportLink("financial", "Bill Wise Profit") },
      { label: "Trial Balance", href: "/accounting/trial-balance" },
      { label: "Balance Sheet", href: "/accounting/balance-sheet" },
    ],
  },
  {
    icon: Users,
    label: "Party Reports",
    items: [
      { label: "Party Statement", href: reportLink("franchise", "Party Statement") },
      { label: "Party Wise Profit & Loss", href: reportLink("franchise", "Party wise Profit & Loss") },
      { label: "All Parties", href: reportLink("franchise", "All parties") },
      { label: "Party Report By Item", href: reportLink("franchise", "Party Report By Item") },
      { label: "Sale Purchase By Party", href: reportLink("franchise", "Sale Purchase By Party") },
      { label: "Sale Purchase By Party Group", href: reportLink("franchise", "Sale Purchase By Party Group") },
    ],
  },
  {
    icon: Package,
    label: "Item / Stock Reports",
    items: [
      { label: "Stock Summary", href: reportLink("inventory", "Stock summary") },
      { label: "Item Report By Party", href: reportLink("inventory", "Item Report By Party") },
      { label: "Item Wise Profit & Loss", href: reportLink("inventory", "Item Wise Profit And Loss") },
      { label: "Item Category Wise Profit", href: reportLink("inventory", "Item Category Wise Profit And Loss") },
      { label: "Low Stock Summary", href: reportLink("inventory", "Low Stock Summary") },
      { label: "Stock Detail", href: reportLink("inventory", "Stock Detail") },
      { label: "Item Detail", href: reportLink("inventory", "Item Detail") },
      { label: "Sale / Purchase By Item Category", href: reportLink("inventory", "Sale/ Purchase Report By Item Category") },
      { label: "Stock Summary By Item Category", href: reportLink("inventory", "Stock Summary Report By Item Category") },
      { label: "Item Wise Discount", href: reportLink("inventory", "Item Wise Discount") },
    ],
  },
  {
    icon: TrendingUp,
    label: "Business Status",
    items: [
      { label: "Bank Statement", href: reportLink("financial", "Bank Statement") },
    ],
  },
  {
    icon: Receipt,
    label: "Tax / GST Reports",
    items: [
      { label: "GST Report", href: reportLink("financial", "GST Report") },
      { label: "GST Rate Report", href: reportLink("financial", "GST Rate Report") },
      { label: "TDS Payable", href: reportLink("financial", "TDS Payable") },
      { label: "TDS Receivable", href: reportLink("financial", "TDS Receivable") },
    ],
  },
  {
    icon: Wallet,
    label: "Expense Reports",
    items: [
      { label: "Expense Report", href: reportLink("financial", "Expense") },
      { label: "Expense Category Report", href: reportLink("financial", "Expense Category Report") },
      { label: "Expense Item Report", href: reportLink("financial", "Expense Item Report") },
    ],
  },
  {
    icon: ClipboardList,
    label: "Sales Order Reports",
    items: [
      { label: "Sale Orders", href: reportLink("financial", "Sale Orders") },
      { label: "Sale Order Item", href: reportLink("financial", "Sale Order Item") },
    ],
  },
  {
    icon: Store,
    label: "Franchise Reports",
    items: [
      { label: "Franchise Outstanding", href: reportLink("franchise", "Franchise Dues & Balances") },
    ],
  },
  {
    icon: CreditCard,
    label: "Loan Account Reports",
    items: [
      { label: "Loan Statement", href: reportLink("financial", "Loan Statement") },
    ],
  },
  {
    icon: Receipt,
    label: "GST Reports",
    items: [
      { label: "GSTR-1", href: "/reports/gst/gstr-1" },
      { label: "GSTR-2", href: "/reports/gst/gstr-2" },
      { label: "GSTR-3B", href: "/reports/gst/gstr-3b" },
      { label: "GSTR-9", href: "/reports/gst/gstr-9" },
      { label: "Sales Summary (HSN)", href: "/reports/gst/hsn-summary" },
    ],
  },
];

// Franchise REPORTS mirrors HQ's REPORT_GROUPS, minus the two groups that are
// intentionally HQ-only (franchise-wide rollups / loans aren't branch-level data).
const FRANCHISE_REPORT_GROUPS = REPORT_GROUPS.filter(
  (g) => g.label !== "Franchise Reports" && g.label !== "Loan Account Reports"
);

// One collapsible "Reports" entry holding every report category (level 2)
// and its existing report pages (level 3). Routes are unchanged — only how
// they're grouped in the sidebar.
const reportsMenu = (groups: typeof REPORT_GROUPS, roles: string[]): MenuItem => ({
  icon: BarChart3,
  label: "Reports",
  href: "/reports",
  roles,
  children: groups.flatMap((g) => g.items),
  groups: groups.map((g) => ({ icon: g.icon, label: g.label, children: g.items })),
});

// ─── SUPER_ADMIN (HQ CONTROL CENTER) ──────────────────────────────────────────
export const SUPER_ADMIN_SIDEBAR: MenuSection[] = [
  {
    title: "DASHBOARD",
    items: [
      {
        icon: LayoutDashboard,
        label: "Executive Dashboard",
        href: "/",
        roles: SUPER_ONLY,
      },
    ],
  },
  {
    title: "PROCUREMENT",
    items: [
      {
        icon: Users,
        label: "Vendors",
        href: "/vendors",
        roles: SUPER_ONLY,
      },
      {
        icon: ClipboardList,
        label: "Purchase Orders",
        href: "/purchases/orders",
        roles: SUPER_ONLY,
      },
      {
        icon: PackageCheck,
        label: "GRN",
        href: "/purchases/grn",
        roles: SUPER_ONLY,
      },
      {
        icon: Receipt,
        label: "Purchase Bills",
        href: "/purchases/invoices",
        roles: SUPER_ONLY,
      },
      {
        icon: Undo2,
        label: "Purchase Returns",
        href: "/purchases/returns",
        roles: SUPER_ONLY,
      },
    ],
  },
  {
    title: "FORMULATION",
    items: [
      {
        icon: ChefHat,
        label: "Recipes",
        href: "/production/recipes",
        roles: SUPER_ONLY,
      },
    ],
  },
  {
    title: "PRODUCTION",
    items: [
      {
        icon: ClipboardList,
        label: "Production Planning",
        href: "/production",
        roles: SUPER_ONLY,
      },
      {
        icon: Factory,
        label: "Batch Manufacturing",
        href: "/production/batches",
        roles: SUPER_ONLY,
      },
      // QC lives inside Batch Manufacturing (Quality Control tab) and Batch
      // Recall has no sidebar entry; their pages/APIs are untouched.
      // With Labels & Barcodes on, packaging is the original two-step flow
      // (Queue -> Labels -> Confirm). Off, it is one merged screen.
      ...(PRODUCTION_FEATURES.labels
        ? [
            {
              icon: ClipboardList,
              label: "Packaging Queue",
              href: "/packaging/queue",
              roles: SUPER_ONLY,
            },
            {
              icon: Barcode,
              label: "Labels & Barcodes",
              href: "/packaging/labels",
              roles: SUPER_ONLY,
            },
            {
              icon: PackageCheck,
              label: "Confirm Packaging",
              href: "/packaging/confirm",
              roles: SUPER_ONLY,
            },
          ]
        : [
            {
              icon: PackageCheck,
              label: "Packaging & Confirmation",
              href: "/packaging",
              roles: SUPER_ONLY,
            },
          ]),
      // Selling price per packaged lot — priced right after packaging.
      {
        icon: Tags,
        label: "Set Price",
        href: "/sales/set-price",
        roles: SUPER_ONLY,
      },
      {
        icon: Undo2,
        label: "Wastage",
        href: "/production/wastage",
        roles: SUPER_ONLY,
      },
    ],
  },

  {
    title: "INVENTORY",
    items: [
      {
        icon: Layers,
        label: "Stock Hub",
        href: "/inventory/stock",
        roles: SUPER_ONLY,
      },
      {
        icon: FileCheck2,
        label: "HSN & GST Rates",
        href: "/inventory/hsn-gst",
        roles: SUPER_ONLY,
      },

      {
        icon: Clock,
        label: "Expiry Tracking",
        href: "/inventory/expiry-tracking",
        roles: SUPER_ONLY,
      },
    ],
  },
  {
    title: "POS",
    items: [
      {
        icon: Store,
        label: "Counter Billing",
        href: "/pos",
        roles: SUPER_ONLY,
      },
      {
        icon: Undo2,
        label: "Returns",
        href: "/sales/returns",
        roles: SUPER_ONLY,
      },
      {
        icon: Clock,
        label: "Day Closing",
        href: "/pos/settlement",
        roles: SUPER_ONLY,
      },
    ],
  },
  {
    title: "PARTNERS",
    items: [
      {
        icon: Users,
        label: "Customers",
        href: "/customers",
        roles: SUPER_ONLY,
      },
      {
        icon: Store,
        label: "Dealers",
        href: "/franchise/dealers",
        roles: SUPER_ONLY,
      },
    ],
  },
  {
    title: "SALE",
    items: [
      {
        icon: FileText,
        label: "Estimate",
        href: "/sales/estimation",
        roles: SUPER_ONLY,
      },
      {
        icon: ClipboardList,
        label: "Sales Orders",
        href: "/sales/orders",
        roles: SUPER_ONLY,
      },
      {
        icon: FilePlus2,
        label: "Proforma Invoice",
        href: "/sales/proforma-invoice",
        roles: SUPER_ONLY,
      },
      {
        icon: Receipt,
        label: "Sale Invoice",
        href: "/sales/invoices",
        roles: SUPER_ONLY,
      },
      {
        icon: FileCheck2,
        label: "E-Way Bills",
        href: "/sales/eway-bill",
        roles: SUPER_ONLY,
      },
      {
        icon: Wallet,
        label: "Payments",
        href: "/sales/payment-in",
        roles: SUPER_ONLY,
      },
    ],
  },
  {
    title: "DISPATCH",
    items: [
      {
        icon: Truck,
        label: "Delivery Challan",
        href: "/sales/delivery-challan",
        roles: SUPER_ONLY,
      },
      {
        icon: PackageCheck,
        label: "Transit Stock",
        href: "/dispatch/transit-stock",
        roles: SUPER_ONLY,
      },
      {
        icon: MapPin,
        label: "Dispatch Tracking",
        href: "/delivery",
        roles: SUPER_ONLY,
      },
    ],
  },
  {
    title: "SHIPPING", items: [
      { icon: Truck, label: "Shipments", href: "/shipping", roles: SUPER_ONLY },
      { icon: PackageCheck, label: "Shipping Settings", href: "/shipping/settings", roles: SUPER_ONLY },
    ],
  },
  {
    title: "FRANCHISE",
    items: [
      {
        icon: Building2,
        label: "Franchise Management",
        href: "/franchise",
        roles: SUPER_ONLY,
      },
      {
        icon: MessagesSquare,
        label: "Franchise Chat",
        href: "/chat",
        roles: SUPER_ONLY,
        badge: "chat",
      },
      // {
      //   icon: Package,
      //   label: "Outlet Inventory",
      //   href: "/franchise/stock",
      //   roles: SUPER_ONLY,
      // },
      {
        icon: ClipboardList,
        label: "Product Requests",
        href: "/franchise/requests",
        roles: SUPER_ONLY,
        badge: "franchise-requests",
      },
      {
        icon: ShoppingCart,
        label: "Franchise Orders",
        href: "/franchise-orders",
        roles: SUPER_ONLY,
        badge: "franchise-orders",
      },
      {
        icon: CreditCard,
        label: "Settlement",
        href: "/franchise/payments",
        roles: SUPER_ONLY,
      },
      {
        icon: Landmark,
        label: "Outstanding",
        href: "/accounting/ledgers",
        roles: SUPER_ONLY,
      },
      {
        icon: Landmark,
        label: "Bank Accounts",
        href: "/franchise/bank-accounts",
        roles: FRANCHISE_ONLY,
      },
    ],
  },
  {
    title: "WAREHOUSE",
    items: [
      {
        icon: Warehouse,
        label: "Manage Warehouses",
        href: "/warehouse/manage",
        roles: SUPER_ONLY,
      },
      {
        icon: Building2,
        label: "Franchise Warehouses",
        href: "/franchise/warehouses",
        roles: SUPER_ONLY,
      },
    ],
  },
  {
    title: "ACCOUNTS",
    items: [
      {
        icon: Wallet,
        label: "Cash Flow",
        href: "/accounting/cash-flow",
        roles: SUPER_ONLY,
      },
      {
        icon: Landmark,
        label: "Receivables",
        href: "/accounting/receivables",
        roles: SUPER_ONLY,
      },
      {
        icon: Landmark,
        label: "Payables",
        href: "/accounting/payables",
        roles: SUPER_ONLY,
      },
      {
        icon: TrendingUp,
        label: "Expenses",
        href: "/accounting/expenses",
        roles: SUPER_ONLY,
      },
      {
        icon: Landmark,
        label: "Bank Accounts",
        href: "/banking/accounts",
        roles: SUPER_ONLY,
      },
    ],
  },
  {
    title: "REPORTS",
    items: [reportsMenu(REPORT_GROUPS, SUPER_ONLY)],
  },
  {
    title: "SYSTEM",
    items: [
      {
        icon: User,
        label: "Users",
        href: "/admin/users",
        roles: SUPER_ONLY,
      },
      // {
      //   icon: UserCheck,
      //   label: "Approval Workflows",
      //   href: "/admin/approvals",
      //   roles: SUPER_ONLY,
      // },
      {
        icon: FileClock,
        label: "Audit Logs",
        href: "/audit/logs",
        roles: SUPER_ONLY,
      },
      {
        icon: Settings,
        label: "Settings",
        href: "/settings/user/profile",
        roles: SUPER_ONLY,
      },
    ],
  },
  {
    title: "WEBSITE",
    items: [
      {
        icon: BarChart3,
        label: "Website Dashboard",
        href: "/sales/website-dashboard",
        roles: SUPER_ONLY,
      },
      {
        icon: Globe,
        label: "Website Orders",
        href: "/sales/online-orders",
        roles: SUPER_ONLY,
        badge: "website-orders",
      },
    ],
  },
];

// ─── FRANCHISE_ADMIN (BRANCH OPERATOR) ────────────────────────────────────────
// Mirrors the HQ module's structure/functionality wherever the workflow spec
// calls for it (Wholesale & Dispatch, Financial, Reports), but every route here
// is franchise-scoped data — it never reads or writes HQ-wide records.
// Sections, order and labels follow SUPER_ADMIN_SIDEBAR, so both menus read the
// same. HQ-only sections (Website, Formulation, Production) are left out; HEAD OFFICE is
// the branch side of HQ's FRANCHISE section.
export const franchiseMenuSections: MenuSection[] = [
  {
    title: "DASHBOARD",
    items: [
      { icon: LayoutDashboard, label: "Branch Dashboard", href: "/franchise/dashboard", roles: FRANCHISE_ONLY },
    ],
  },
  {
    title: "PROCUREMENT",
    items: [
      // The branch's own vendors and bills. Finished goods come from HQ (Head Office).
      { icon: Users, label: "Vendors", href: "/vendors", roles: FRANCHISE_ONLY },
      { icon: ClipboardList, label: "Purchase Orders", href: "/purchases/orders", roles: FRANCHISE_ONLY },
      { icon: PackageCheck, label: "GRN", href: "/purchases/grn", roles: FRANCHISE_ONLY },
      { icon: Receipt, label: "Purchase Bills", href: "/purchases/invoices", roles: FRANCHISE_ONLY },
      { icon: Undo2, label: "Purchase Returns", href: "/purchases/returns", roles: FRANCHISE_ONLY },
      { icon: FileText, label: "Purchase Requests", href: "/purchases/requests", roles: FRANCHISE_ONLY },
      { icon: FileCheck2, label: "Debit Notes", href: "/purchases/debit-notes", roles: FRANCHISE_ONLY },
    ],
  },
  {
    title: "INVENTORY",
    items: [
      { icon: Layers, label: "Product Inventory", href: "/franchise/stock", roles: FRANCHISE_ONLY },
      { icon: Package, label: "Materials", href: "/franchise/materials", roles: FRANCHISE_ONLY },
      { icon: Clock, label: "Expiry Tracking", href: "/inventory/expiry-tracking", roles: FRANCHISE_ONLY },
    ],
  },
  {
    title: "POS",
    items: [
      { icon: Store, label: "Counter Billing", href: "/pos", roles: FRANCHISE_ONLY },
      { icon: Undo2, label: "Returns", href: "/sales/returns", roles: FRANCHISE_ONLY },
      { icon: Clock, label: "Day Closing", href: "/pos/settlement", roles: FRANCHISE_ONLY },
    ],
  },
  {
    title: "PARTNERS",
    items: [
      { icon: Users, label: "Customers", href: "/customers", roles: FRANCHISE_ONLY },
      { icon: Store, label: "Dealers", href: "/franchise/dealers", roles: FRANCHISE_ONLY },
    ],
  },
  {
    title: "SALE",
    items: [
      { icon: FileText, label: "Estimate", href: "/sales/estimation", roles: FRANCHISE_ONLY },
      { icon: ClipboardList, label: "Sales Orders", href: "/sales/orders", roles: FRANCHISE_ONLY },
      { icon: FilePlus2, label: "Proforma Invoice", href: "/sales/proforma-invoice", roles: FRANCHISE_ONLY },
      { icon: Receipt, label: "Sale Invoice", href: "/sales/invoices", roles: FRANCHISE_ONLY },
      { icon: FileCheck2, label: "E-Way Bills", href: "/sales/eway-bill", roles: FRANCHISE_ONLY },
      { icon: Wallet, label: "Payments", href: "/sales/payment-in", roles: FRANCHISE_ONLY },
    ],
  },
  {
    title: "DISPATCH",
    items: [
      { icon: Truck, label: "Delivery Challan", href: "/sales/delivery-challan", roles: FRANCHISE_ONLY },
      { icon: PackageCheck, label: "Transit Stock", href: "/dispatch/transit-stock", roles: FRANCHISE_ONLY },
      { icon: MapPin, label: "Dispatch Tracking", href: "/delivery", roles: FRANCHISE_ONLY },
    ],
  },
  {
    title: "SHIPPING", items: [{ icon: Truck, label: "Shipments", href: "/shipping", roles: FRANCHISE_ONLY }],
  },
  {
    title: "HEAD OFFICE",
    items: [
      { icon: MessagesSquare, label: "Chat with Super Admin", href: "/chat", roles: FRANCHISE_ONLY, badge: "chat" },
      { icon: ClipboardList, label: "Product Requests", href: "/franchise/requests", roles: FRANCHISE_ONLY },
      { icon: ShoppingCart, label: "Product Orders", href: "/franchise-orders", roles: FRANCHISE_ONLY },
      { icon: PackageCheck, label: "Incoming Stock", href: "/purchases/inward", roles: FRANCHISE_ONLY },
    ],
  },
  {
    title: "WAREHOUSE",
    items: [
      { icon: Warehouse, label: "Warehouse", href: "/warehouse", roles: FRANCHISE_ONLY },
    ],
  },
  {
    title: "ACCOUNTS",
    items: [
      { icon: Wallet, label: "Cash Flow", href: "/accounting/cash-flow", roles: FRANCHISE_ONLY },
      { icon: Landmark, label: "Receivables", href: "/accounting/receivables", roles: FRANCHISE_ONLY },
      // The branch's own vendor bills. What it owes HQ is paid on Product Orders.
      { icon: Landmark, label: "Payables", href: "/accounting/payables", roles: FRANCHISE_ONLY },
      { icon: TrendingUp, label: "Expenses", href: "/accounting/expenses", roles: FRANCHISE_ONLY },
      { icon: Landmark, label: "Bank Accounts", href: "/franchise/bank-accounts", roles: FRANCHISE_ONLY },
    ],
  },
  {
    title: "REPORTS",
    items: [reportsMenu(FRANCHISE_REPORT_GROUPS, FRANCHISE_ONLY)],
  },
  {
    title: "SYSTEM",
    items: [
      { icon: Settings, label: "Branch Profile", href: "/profile/agency", roles: FRANCHISE_ONLY },
    ],
  },
];

export const menuItems = [
  ...SUPER_ADMIN_SIDEBAR.flatMap(s => s.items),
  ...franchiseMenuSections.flatMap(s => s.items)
];
