const HQ_ONLY_PREFIXES = [
  "/shipping/settings",
  "/production",
  "/packaging",
  "/recipes",
  "/hr",
  "/payroll",
  "/admin",
  "/audit",
  "/central-warehouse",
  "/banking",
  "/vendors/leads",
  "/purchases/rfq",
  "/purchases/qc",
  "/purchases/hire-vendors",
  "/sales/set-price",
  "/sales/online-orders",
  "/sales/website-dashboard",
  "/settings/company",
  "/franchise/warehouses",
  "/franchise/payments",
  "/franchise/supplier-ledger",
  "/franchise/business-owners",
  "/setup",
  "/inventory/stock",
  "/inventory/hsn-gst",
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Where a branch lands instead: the HQ stock hub has a branch page of its own. */
export function branchHomeFor(pathname: string): string {
  return matchesPrefix(pathname, "/inventory/stock") ? "/franchise/stock" : "/franchise/dashboard";
}

export function isHqOnlyPath(pathname: string): boolean {
  const clean = pathname.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (clean === "/franchise") {
    return true;
  }
  return HQ_ONLY_PREFIXES.some((prefix) => matchesPrefix(clean, prefix));
}
