import { useEffect, useState } from "react";
import api from "@/lib/api";

/** Money comes in as Cash or Online (Razorpay). Credit is not a payment; it is what stays due. */
export type PayWay = "CASH" | "ONLINE";

export interface OnlinePayment {
  id: string;
  purpose: string;
  status: "CREATED" | "PAID" | "POSTED" | "REFUNDED" | "CLOSED";
  mode: "test" | "live";
  amount: number;
  description: string;
  paymentLinkUrl: string | null;
  razorpayPaymentId: string | null;
  fee: number | null;
  problem: string | null;
  resultId: string | null;
  resultNumber: string | null;
  createdBy: string | null;
  /** The branch whose own Razorpay took it; empty = HQ's. */
  collectorId?: string | null;
  collectedBy?: string;
  createdAt: string;
}
/** `branch`: these are the branch's own keys, not HQ's. */
export interface OnlineConfig { enabled: boolean; mode: "test" | "live" | null; webhook: boolean; branch?: boolean }
export interface BranchRazorpayRow { franchiseId: string; name: string; connected: boolean; mode: "test" | "live" | null; keyId: string | null; webhook: boolean }

export const onlinePaymentsApi = {
  config: (ownCustomers = false) => api.get("/api/online-payments/config", ownCustomers ? { params: { collect: 1 } } : undefined),
  branches: () => api.get("/api/online-payments/branches"),
  connectBranch: (body: { franchiseId: string; keyId: string; keySecret: string; webhookSecret: string }) => api.put("/api/online-payments/branches", body),
  disconnectBranch: (franchiseId: string) => api.delete("/api/online-payments/branches", { params: { franchiseId } }),
  list: (params: { status?: string; page?: number } = {}) => api.get("/api/online-payments", { params }),
  start: (body: Record<string, unknown>) => api.post("/api/online-payments", body),
  confirm: (id: string, body: { razorpayPaymentId: string; razorpaySignature: string }) => api.post(`/api/online-payments/${id}/confirm`, body),
  refresh: (id: string) => api.post(`/api/online-payments/${id}/refresh`),
  refund: (id: string) => api.post(`/api/online-payments/${id}/refund`),
};

/** HQ's Razorpay, or with `ownCustomers` the one that takes money from this login's customers. */
export function useOnlineConfig(ownCustomers = false): OnlineConfig | null {
  const [config, setConfig] = useState<OnlineConfig | null>(null);
  useEffect(() => {
    let live = true;
    (async () => { const res = await onlinePaymentsApi.config(ownCustomers); if (live && res?.data) setConfig(res.data); })().catch(() => {});
    return () => { live = false; };
  }, [ownCustomers]);
  return config;
}

let script: Promise<void> | null = null;
function loadCheckout(): Promise<void> {
  if ((window as any).Razorpay) return Promise.resolve();
  if (!script) {
    script = new Promise<void>((resolve, reject) => {
      const el = document.createElement("script");
      el.src = "https://checkout.razorpay.com/v1/checkout.js";
      el.onload = () => resolve();
      el.onerror = () => { script = null; el.remove(); reject(new Error("The Razorpay screen could not be opened. Check the internet connection.")); };
      document.body.appendChild(el);
    });
  }
  return script;
}

export class PaymentCancelled extends Error {
  constructor() { super("Payment was not completed. Nothing was saved."); this.name = "PaymentCancelled"; }
}

/**
 * Opens Razorpay for an amount the server works out, and resolves once the
 * server has checked the payment and saved the order, bill or receipt.
 */
export async function payOnline(body: Record<string, unknown>, prefill?: { name?: string; contact?: string; email?: string }): Promise<OnlinePayment> {
  await loadCheckout();
  const { data } = await onlinePaymentsApi.start(body);
  const answer = await new Promise<any | null>((resolve, reject) => {
    try {
      new (window as any).Razorpay({
        key: data.keyId, order_id: data.razorpayOrderId, amount: data.amountPaise, currency: "INR",
        name: "Kiddos Foods", description: data.description, prefill, theme: { color: "#f58220" },
        handler: (result: any) => resolve(result),
        modal: { ondismiss: () => resolve(null), confirm_close: true },
      }).open();
    } catch (e) { reject(e); }
  });
  try {
    if (answer) {
      return (await onlinePaymentsApi.confirm(data.id, { razorpayPaymentId: answer.razorpay_payment_id, razorpaySignature: answer.razorpay_signature })).data;
    }
    // Closed the window: the payment may still have gone through (UPI approved late).
    const now: OnlinePayment = (await onlinePaymentsApi.refresh(data.id)).data;
    if (now.status !== "CREATED" && now.status !== "CLOSED") return now;
  } catch (e) {
    throw new Error(answer
      ? "The payment went through but could not be saved just now. Do not pay again: it is checked again automatically. See Cash & Online."
      : "Could not check the payment. If money was taken, do not pay again. See Cash & Online.");
  }
  throw new PaymentCancelled();
}

/** Text for a payment that was taken but could not be booked. */
export const notBooked = (p: OnlinePayment) =>
  p.status === "PAID" ? `₹${p.amount} was received, but could not be saved: ${p.problem || "try again"}. It can be retried or refunded in Cash & Online.` : null;

export const errorText = (e: any, fallback: string): string =>
  e?.response?.data?.error || e?.response?.data?.message || e?.message || fallback;
