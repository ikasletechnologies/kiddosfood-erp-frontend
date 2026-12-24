import { useEffect, useState } from "react";
import { franchiseProductRequestsApi } from "@/lib/api/franchise.api";

export interface WaitingItem {
  kind: "REQUEST" | "ORDER" | "PAYMENT";
  id: string;
  number: string;
  franchise: string;
  createdAt: string;
  items: { name: string; quantity: number }[];
  /** Money to confirm (PAYMENT only). */
  amount?: number;
}
export interface FranchiseWaiting {
  requests: number;
  orders: number;
  payments: number;
  latest: WaitingItem[];
}

const NOTHING: FranchiseWaiting = { requests: 0, orders: 0, payments: 0, latest: [] };
const CHECK_MS = 60_000;
/** Sent on window whenever a request or order changes (NotificationContext). */
const CHANGED = ["erp:refresh-product-requests", "erp:refresh-franchise-orders"];

/** What the franchises asked for or paid, and HQ still has to decide or confirm. */
export function useFranchiseWaiting(enabled: boolean): FranchiseWaiting {
  const [waiting, setWaiting] = useState(NOTHING);

  useEffect(() => {
    if (!enabled) {
      setWaiting(NOTHING);
      return;
    }
    let latest = 0;
    const check = async () => {
      const seq = ++latest;
      try {
        const { data } = await franchiseProductRequestsApi.waitingForHq();
        if (seq === latest) setWaiting({ requests: data?.requests || 0, orders: data?.orders || 0, payments: data?.payments || 0, latest: data?.latest || [] });
      } catch {
        // Keeps the last numbers; the next check tries again.
      }
    };
    check();
    const timer = setInterval(check, CHECK_MS);
    CHANGED.forEach((e) => window.addEventListener(e, check));
    return () => {
      latest = -1;
      clearInterval(timer);
      CHANGED.forEach((e) => window.removeEventListener(e, check));
    };
  }, [enabled]);

  return waiting;
}
