const HQ_ONLY_PREFIXES = [
  "/production",
  "/packaging",
  "/recipes",
  "/hr",
  "/payroll",
  "/admin",
  "/audit",
  "/central-warehouse",
  "/banking",
  "/vendors",
  "/purchases",
  "/sales/set-price",
  "/accounting/payables",
  "/settings/company",
  "/franchise/warehouses",
  "/franchise/payments",
  "/franchise/supplier-ledger",
  "/franchise/business-owners",
  "/setup",
  "/inventory/stock",
];

const OPEN_EXCEPTIONS = ["/purchases/inward"];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Where a branch lands instead: the HQ stock hub has a branch page of its own. */
export function branchHomeFor(pathname: string): string {
  return matchesPrefix(pathname, "/inventory/stock") ? "/franchise/stock" : "/franchise/dashboard";
}

export function isHqOnlyPath(pathname: string): boolean {
  const clean = pathname.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (OPEN_EXCEPTIONS.some((open) => matchesPrefix(clean, open))) {
    return false;
  }
  if (clean === "/franchise") {
    return true;
  }
  return HQ_ONLY_PREFIXES.some((prefix) => matchesPrefix(clean, prefix));
}
