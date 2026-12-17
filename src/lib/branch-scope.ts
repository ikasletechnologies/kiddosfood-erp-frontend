/**
 * Which branch's books HQ is looking at on purchase and report screens.
 * BranchScope (the bar above those screens) sets it; the API client adds it to
 * the matching requests as ?franchiseId=. The server decides what a login may
 * see: a branch login always gets its own records, whatever is sent here.
 */
export type ScopeKind = "purchases" | "gst" | "registers" | "reports";
export const HQ = "hq";
export const ALL = "all";

const DEFAULTS: Record<ScopeKind, string> = { purchases: HQ, gst: HQ, registers: HQ, reports: ALL };
const REPORTS = /^\/api\/reports\/(?!gst-registrations)/;
const READS: Record<ScopeKind, RegExp> = {
  purchases: /^\/api\/(vendors(\/summary|\/filter)?|purchase-orders|grn|vendor-invoices|purchase\/returns|purchase-requests|raw-materials|accounts|warehouses)$/,
  gst: REPORTS,
  registers: REPORTS,
  reports: REPORTS,
};
/** New records HQ adds while a branch is selected belong to that branch. */
const CREATES = /^\/api\/(vendors|purchase-requests|raw-materials)$/;

let active: ScopeKind | null = null;
const listeners = new Set<() => void>();
const storageKey = (kind: ScopeKind) => `hq_branch_scope_${kind}`;

export function getScope(kind: ScopeKind): string {
  if (typeof window === "undefined") return DEFAULTS[kind];
  try {
    return window.sessionStorage.getItem(storageKey(kind)) || DEFAULTS[kind];
  } catch {
    return DEFAULTS[kind];
  }
}
export const defaultScope = (kind: ScopeKind) => DEFAULTS[kind];

export function setScope(kind: ScopeKind, value: string) {
  try {
    window.sessionStorage.setItem(storageKey(kind), value);
  } catch { /* the choice just isn't remembered */ }
  listeners.forEach((l) => l());
}

export function subscribeScope(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The screens on display; null when none of them shows the bar. */
export function setActiveScope(kind: ScopeKind | null) {
  active = kind;
}

/** Adds the chosen branch to a request, unless the caller named one. */
export function applyBranchScope(config: { method?: string; url?: string; params?: any; data?: any }) {
  if (!active || !config.url) return;
  const url = config.url.split("?")[0];
  const scope = getScope(active);
  const method = (config.method || "get").toLowerCase();
  if (method === "get" && url === "/api/settings/company") {
    // Printed orders and bills carry the details of the branch that made them.
    if (scope !== HQ && scope !== ALL && !config.params?.franchiseId) config.params = { ...config.params, franchiseId: scope };
  } else if (method === "get" && READS[active].test(url)) {
    if (!config.params?.franchiseId) config.params = { ...config.params, franchiseId: scope };
  } else if (method === "post" && active === "purchases" && scope !== HQ && scope !== ALL && CREATES.test(url)) {
    if (config.data && typeof config.data === "object" && !config.data.franchiseId) config.data = { ...config.data, franchiseId: scope };
  }
}
