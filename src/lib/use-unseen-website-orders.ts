import { useEffect, useState } from "react";
import { onlineOrdersApi } from "@/lib/api/online-orders.api";

/** Sent on window when an order arrives from the website. */
export const WEBSITE_ORDER_ARRIVED = "erp:website-order-arrived";
/** Sent on window with the ids of the orders that were just seen. */
export const WEBSITE_ORDERS_SEEN = "erp:website-orders-seen";

const CHECK_MS = 60_000;

/** How many website orders HQ has not looked at yet. */
export function useUnseenWebsiteOrders(enabled: boolean): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setCount(0);
      return;
    }
    let latest = 0;
    const check = async () => {
      const seq = ++latest;
      try {
        const res = await onlineOrdersApi.unseen();
        if (seq === latest) setCount(res.data.count);
      } catch {
        // Keeps the last number; the next check tries again.
      }
    };
    check();
    const timer = setInterval(check, CHECK_MS);
    window.addEventListener(WEBSITE_ORDER_ARRIVED, check);
    window.addEventListener(WEBSITE_ORDERS_SEEN, check);
    return () => {
      latest = -1;
      clearInterval(timer);
      window.removeEventListener(WEBSITE_ORDER_ARRIVED, check);
      window.removeEventListener(WEBSITE_ORDERS_SEEN, check);
    };
  }, [enabled]);

  return count;
}
