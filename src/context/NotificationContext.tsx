"use client";

import { shipmentStatusText } from "@/lib/shipment-status";
import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from "react";
import { io } from "socket.io-client";
import { useAuth } from "./AuthContext";
import toast from "react-hot-toast";
import { formatCurrency } from "@/lib/utils";
import { WEBSITE_ORDER_ARRIVED, WEBSITE_ORDERS_SEEN } from "@/lib/use-unseen-website-orders";

export interface Notification {
  id: string;
  type: "success" | "warning" | "info" | "alert";
  title: string;
  message: string;
  time: string;
  read: boolean;
  link?: string;
  targetRole?: "SUPER_ADMIN" | "FRANCHISE" | "ALL";
  targetFranchiseId?: string | null;
  franchiseId?: string | null;
  franchiseName?: string | null;
  createdAt?: number;
}

interface NotificationContextType {
  notifications: Notification[];
  unreadCount: number;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  removeNotification: (id: string) => void;
  addNotification: (notif: Omit<Notification, "id" | "time" | "read"> & { id?: string; time?: string; read?: boolean }) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:5000";

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);

  // Compute tenant-scoped storage key
  const getStorageKey = useCallback((u: any) => {
    if (!u) return "erp_notifications_anon";
    const rawRole = (u?.role as any)?.name ?? u?.role ?? "";
    const role = typeof rawRole === "string" ? rawRole.toUpperCase() : "";
    if (role === "SUPER_ADMIN") {
      return "erp_notifications_super_admin";
    }
    if (u?.franchiseId) {
      return `erp_notifications_franchise_${u.franchiseId}`;
    }
    return `erp_notifications_user_${u?.id || "default"}`;
  }, []);

  // "" while another user's list is still on screen: nothing is saved until
  // the new user's own list has been loaded.
  const activeStorageKeyRef = useRef<string>("");
  const nextStorageKeyRef = useRef<string>("erp_notifications_anon");

  // Load from tenant-scoped localStorage on mount & when user/franchise changes
  useEffect(() => {
    const rawRole = (user?.role as any)?.name ?? user?.role ?? "";
    const role = typeof rawRole === "string" ? rawRole.toUpperCase() : "";
    const isSuperAdmin = role === "SUPER_ADMIN";
    const userFranchiseId = user?.franchiseId;

    const key = getStorageKey(user);
    activeStorageKeyRef.current = "";
    nextStorageKeyRef.current = key;

    const saved = typeof window !== "undefined" ? localStorage.getItem(key) : null;
    if (saved) {
      try {
        const parsed: Notification[] = JSON.parse(saved);
        // Sanitize: ensure no cross-role or cross-franchise leakage
        const filtered = parsed.filter((n) => {
          if (isSuperAdmin) {
            return n.targetRole !== "FRANCHISE" || !n.targetFranchiseId;
          }
          if (userFranchiseId) {
            if (n.targetRole === "SUPER_ADMIN") return false;
            if (n.targetFranchiseId && n.targetFranchiseId !== userFranchiseId) return false;
            if (n.franchiseId && n.franchiseId !== userFranchiseId && n.targetRole !== "ALL") return false;
            return true;
          }
          return true;
        });
        setNotifications(filtered);
      } catch (e) {
        console.error("Failed to parse scoped notifications", e);
        setNotifications([]);
      }
    } else {
      setNotifications([]);
    }
  }, [user, getStorageKey]);

  // Save to tenant-scoped localStorage whenever notifications change
  useEffect(() => {
    if (!activeStorageKeyRef.current) {
      activeStorageKeyRef.current = nextStorageKeyRef.current;
      return;
    }
    if (typeof window !== "undefined") {
      localStorage.setItem(activeStorageKeyRef.current, JSON.stringify(notifications));
    }
  }, [notifications]);

  // Seen on the Website Orders page: no longer new in the bell either
  useEffect(() => {
    const onSeen = (e: Event) => {
      const seen = new Set(((e as CustomEvent).detail as string[]).map((id) => `website-order-${id}`));
      setNotifications((prev) => prev.map((n) => (!n.read && seen.has(n.id) ? { ...n, read: true } : n)));
    };
    window.addEventListener(WEBSITE_ORDERS_SEEN, onSeen);
    return () => window.removeEventListener(WEBSITE_ORDERS_SEEN, onSeen);
  }, []);

  const addNotification = useCallback(
    (notif: Omit<Notification, "id" | "time" | "read"> & { id?: string; time?: string; read?: boolean }) => {
      const rawRole = (user?.role as any)?.name ?? user?.role ?? "";
      const role = typeof rawRole === "string" ? rawRole.toUpperCase() : "";
      const isSuperAdmin = role === "SUPER_ADMIN";
      const userFranchiseId = user?.franchiseId;

      // Role & Tenant scoping check
      if (isSuperAdmin) {
        // Super Admin receives HQ-targeted and global notifications
        if (notif.targetRole === "FRANCHISE" && notif.targetFranchiseId) {
          return;
        }
      } else {
        // Franchise user:
        // 1. MUST NOT receive HQ-only notifications
        if (notif.targetRole === "SUPER_ADMIN") {
          return;
        }
        // 2. If targeted to a specific franchise, MUST match current user's franchiseId
        if (notif.targetFranchiseId && userFranchiseId && notif.targetFranchiseId !== userFranchiseId) {
          return;
        }
        // 3. Prevent cross-franchise notifications
        if (notif.franchiseId && userFranchiseId && notif.franchiseId !== userFranchiseId && notif.targetRole !== "ALL") {
          return;
        }
      }

      const newNotif: Notification = {
        id: notif.id || Math.random().toString(36).substring(7),
        time: notif.time || "Just now",
        read: notif.read || false,
        createdAt: notif.createdAt || Date.now(),
        ...notif,
      };

      setNotifications((prev) => {
        // Deduplicate
        if (
          prev.some(
            (p) =>
              p.id === newNotif.id ||
              (p.title === newNotif.title &&
                p.message === newNotif.message &&
                Math.abs((p.createdAt || 0) - (newNotif.createdAt || 0)) < 4000)
          )
        ) {
          return prev;
        }
        return [newNotif, ...prev].slice(0, 50);
      });

      // Show toast
      toast(newNotif.title, {
        icon: "🔔",
        duration: 4500,
      });
    },
    [user]
  );

  useEffect(() => {
    if (!user) return;

    const rawRole = (user?.role as any)?.name ?? user?.role ?? "";
    const role = typeof rawRole === "string" ? rawRole.toUpperCase() : "";
    const isSuperAdmin = role === "SUPER_ADMIN";
    const userFranchiseId = user?.franchiseId;

    const newSocket = io(SOCKET_URL, {
      auth: (cb) => cb({ token: localStorage.getItem("access_token") || "" }),
    });

    newSocket.on("connect", () => {
      console.log("🔌 Connected to Notification System");
      // Subscribe to authorized room
      if (isSuperAdmin) {
        newSocket.emit("join", { room: "super-admin", role: "SUPER_ADMIN" });
      } else if (userFranchiseId) {
        newSocket.emit("join", {
          room: `franchise:${userFranchiseId}`,
          franchiseId: userFranchiseId,
          role: "FRANCHISE_ADMIN",
        });
      }
    });

    // Helper: extracts product summary e.g. "KARI KOZHAMBU · 1000 KG"
    const getProductSummary = (data: any) => {
      const prods = data.products ?? data.items ?? [];
      if (!prods || prods.length === 0) return "";
      const p = prods[0];
      const pName = p.productName || p.product?.name || "Finished Product";
      const qty = p.requestedQuantity || p.quantity || 0;
      const unit = p.unit || p.product?.unit || "KG";
      return prods.length > 1
        ? `${pName} · ${qty} ${unit} (+${prods.length - 1} more)`
        : `${pName} · ${qty} ${unit}`;
    };

    // The server repeats a step (an approved order that is then invoiced), and
    // this screen announces its own cancellations: each step is told once.
    const told = new Set<string>();
    const firstTime = (key: string) => !told.has(key) && !!told.add(key);
    const tellStep = (
      key: string,
      step: { type: Notification["type"]; hq?: [string, string]; branch?: [string, string]; branchLink?: string } | undefined,
      franchiseId: string,
      link: string,
    ) => {
      const mine = !!userFranchiseId && franchiseId === userFranchiseId;
      const text = isSuperAdmin ? step?.hq : mine ? step?.branch : undefined;
      if (!step || !text || !firstTime(key)) return;
      addNotification({
        id: key, type: step.type, title: text[0], message: text[1], franchiseId,
        link: isSuperAdmin ? link : step.branchLink || link,
        ...(isSuperAdmin ? { targetRole: "SUPER_ADMIN" as const } : { targetRole: "FRANCHISE" as const, targetFranchiseId: franchiseId }),
      });
    };

    // ─── Local Immediate Dispatch Listener ──────────────────────
    const handleLocalStockRequest = (e: any) => {
      const detail = e.detail;
      if (!detail) return;

      const reqFid = detail.franchiseId;
      const reqNumber = detail.requestNumber || "Stock Request";
      const fName = detail.franchiseName || "Franchise";
      const summary = getProductSummary(detail);
      const isOrder = detail.isSupplyOrder;
      const targetLink = isOrder
        ? `/franchise-orders?id=${detail.id}`
        : `/franchise/requests?id=${detail.id}`;

      // Stock requests are outbound actions from franchise to HQ.
      // ONLY Super Admin / HQ receives a notification in their panel.
      if (isSuperAdmin) {
        addNotification({
          type: "info",
          title: `New Stock Request from ${fName}`,
          message: summary ? `${summary} · ${reqNumber}` : `New stock request ${reqNumber} from ${fName}`,
          link: targetLink,
          targetRole: "SUPER_ADMIN",
          franchiseId: reqFid,
          franchiseName: fName,
        });
      }
    };

    window.addEventListener("erp:notify-stock-request", handleLocalStockRequest);

    // Listen for POS Orders (Scoped strictly to franchise or Super Admin)
    newSocket.on("new-order", (order: any) => {
      if (!isSuperAdmin && order.franchiseId && order.franchiseId !== userFranchiseId) return;

      if (isSuperAdmin) {
        addNotification({
          type: "success",
          title: "New POS Order",
          message: `Invoice #${order.invoiceNum || order.id?.slice(0, 6)} created for ₹${order.totalAmount || 0}`,
          targetRole: "SUPER_ADMIN",
        });
      } else if (userFranchiseId && order.franchiseId === userFranchiseId) {
        addNotification({
          type: "success",
          title: "New POS Order",
          message: `Invoice #${order.invoiceNum || order.id?.slice(0, 6)} created for ₹${order.totalAmount || 0}`,
          targetRole: "FRANCHISE",
          targetFranchiseId: userFranchiseId,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-pos-orders"));
    });

    // Paid orders from the website (HQ only)
    newSocket.on("new-website-order", (order: any) => {
      if (!isSuperAdmin) return;
      addNotification({
        id: `website-order-${order.id}`,
        type: "success",
        title: "New Website Order",
        message: `${order.orderNumber} from ${order.customerName} for ₹${order.total}`,
        link: "/sales/online-orders",
        targetRole: "SUPER_ADMIN",
      });
      window.dispatchEvent(new CustomEvent(WEBSITE_ORDER_ARRIVED));
    });

    // Listen for Franchise Orders (Created by Franchise &rarr; Notify HQ only)
    newSocket.on("new-franchise-order", (order: any) => {
      const ordFid = order.franchiseId || order.franchise?.id;
      const foNumber = order.orderNumber || `FO-${String(order.id).slice(0, 4).toUpperCase()}`;
      const fName = order.franchise?.name || "Franchise";
      const summary = getProductSummary(order);

      if (isSuperAdmin && !order.fromRequest) {
        addNotification({
          type: "info",
          title: `New Stock Request from ${fName}`,
          message: summary ? `${summary} · ${foNumber}` : `New stock order ${foNumber} from ${fName}`,
          link: `/franchise-orders?id=${order.id}`,
          targetRole: "SUPER_ADMIN",
          franchiseId: ordFid,
          franchiseName: fName,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-franchise-orders"));
    });

    // ─── Franchise Product Request Lifecycle (Strict Scoping) ───
    newSocket.on("product-request:created", (request: any) => {
      const reqFid = request.franchiseId || request.franchise?.id;
      const reqNumber = request.requestNumber || `FPR-${String(request.id).slice(0, 4).toUpperCase()}`;
      const fName = request.franchise?.name || "Franchise";
      const summary = getProductSummary(request);

      if (isSuperAdmin) {
        addNotification({
          type: "info",
          title: `New Product Request from ${fName}`,
          message: summary ? `${summary} · ${reqNumber}` : `New product request ${reqNumber} from ${fName}`,
          link: `/franchise/requests?id=${request.id}`,
          targetRole: "SUPER_ADMIN",
          franchiseId: reqFid,
          franchiseName: fName,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-product-requests"));
    });

    newSocket.on("product-request:approved", (request: any) => {
      const reqFid = request.franchiseId || request.franchise?.id;
      const reqNumber = request.requestNumber || `FPR-${String(request.id).slice(0, 4).toUpperCase()}`;
      const fName = request.franchise?.name || "Franchise";

      if (isSuperAdmin) {
        addNotification({
          type: "success",
          title: "Product Request Approved",
          message: `Request ${reqNumber} for ${fName} approved & converted to Supply Order.`,
          link: `/franchise/requests?id=${request.id}`,
          targetRole: "SUPER_ADMIN",
          franchiseId: reqFid,
        });
      } else if (userFranchiseId && reqFid === userFranchiseId) {
        const notSent = (request.products || []).filter((p: any) => p.itemStatus === "REJECTED").map((p: any) => p.productName);
        addNotification({
          type: notSent.length ? "warning" : "success",
          title: notSent.length ? "Product Request Partly Approved by HQ" : "Product Request Approved by HQ",
          message: notSent.length
            ? `HQ approved ${reqNumber} without: ${notSent.join(", ")}.`
            : `Your Stock Request ${reqNumber} has been APPROVED by Central HQ.`,
          link: `/franchise/requests?id=${request.id}`,
          targetRole: "FRANCHISE",
          targetFranchiseId: reqFid,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-product-requests"));
    });

    newSocket.on("product-request:rejected", (request: any) => {
      const reqFid = request.franchiseId || request.franchise?.id;
      const reqNumber = request.requestNumber || `FPR-${String(request.id).slice(0, 4).toUpperCase()}`;
      const reason = request.rejectionReason || request.adminResponse || "Stock currently unavailable";
      const fName = request.franchise?.name || "Franchise";

      if (isSuperAdmin) {
        addNotification({
          type: "alert",
          title: "Product Request Rejected",
          message: `Request ${reqNumber} for ${fName} was rejected: ${reason}`,
          link: `/franchise/requests?id=${request.id}`,
          targetRole: "SUPER_ADMIN",
          franchiseId: reqFid,
        });
      } else if (userFranchiseId && reqFid === userFranchiseId) {
        addNotification({
          type: "alert",
          title: "Stock Request Rejected",
          message: `Your Stock Request ${reqNumber} was rejected by HQ: ${reason}`,
          link: `/franchise/requests?id=${request.id}`,
          targetRole: "FRANCHISE",
          targetFranchiseId: reqFid,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-product-requests"));
    });

    newSocket.on("product-request:cancelled", (request: any) => {
      const reqFid = request.franchiseId || request.franchise?.id;
      const reqNumber = request.requestNumber || `FPR-${String(request.id).slice(0, 4).toUpperCase()}`;
      const fName = request.franchise?.name || "Franchise";

      if (isSuperAdmin) {
        addNotification({
          type: "warning",
          title: "Product Request Cancelled",
          message: `Request ${reqNumber} of ${fName} was cancelled.`,
          link: `/franchise/requests?id=${request.id}`,
          targetRole: "SUPER_ADMIN",
          franchiseId: reqFid,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-product-requests"));
    });

    newSocket.on("shipment-updated", (s) => {
      const receiver = !isSuperAdmin && !!userFranchiseId && userFranchiseId === s.receiverFranchiseId;
      const receipt = receiver && ["OUT_FOR_DELIVERY", "DELIVERED"].includes(s.status);
      const alertStatuses = ["DELIVERED", "DELIVERY_FAILED", "RTO_INITIATED", "RTO_DELIVERED", "LOST", "DAMAGED", "NEEDS_CHECK", "FAILED"];
      if (!receipt && !alertStatuses.includes(s.status)) return;
      const title = shipmentStatusText(s.status);
      const failure = s.status === "DELIVERY_FAILED" && s.ndrAttempts != null ? "Attempt " + s.ndrAttempts : undefined;
      const message = [s.shipmentNumber, s.sourceNumber, s.awb, failure].filter(Boolean).join(" · ");
      const attempt = s.ndrAttempts == null ? "" : `-${s.ndrAttempts}`;
      tellStep(`shipment-${s.id}-${s.status}${attempt}`, {
        type: s.status === "DELIVERED" ? "success" : "warning", hq: [title, message],
        branch: [title, receipt ? message + ". In Incoming Stock, press Confirm Receipt after counting." : message],
      }, receiver ? s.receiverFranchiseId : s.franchiseId, `/shipping/${s.id}`);
    });

    // ─── Supply Order (FO) Lifecycle (Strict Scoping) ───────────
    newSocket.on("supply-order:created", (order: any) => {
      const ordFid = order.franchiseId || order.franchise?.id;
      const foNumber = order.orderNumber || `FO-${String(order.id).slice(0, 4).toUpperCase()}`;
      const fName = order.franchise?.name || "Franchise";
      const summary = getProductSummary(order);

      if (isSuperAdmin) {
        addNotification({
          type: "info",
          title: `New Supply Order from ${fName}`,
          message: summary ? `${summary} · ${foNumber}` : `New supply order ${foNumber} from ${fName}`,
          link: `/franchise-orders?id=${order.id}`,
          targetRole: "SUPER_ADMIN",
          franchiseId: ordFid,
          franchiseName: fName,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-franchise-orders"));
      window.dispatchEvent(new CustomEvent("erp:refresh-product-requests"));
    });

    // Approved, dispatched, received or cancelled: told to HQ and to that branch, once per step.
    newSocket.on("franchise-order-updated", (order: any) => {
      const ordFid = order.franchiseId || order.franchise?.id;
      const foNumber = order.orderNumber || `FO-${String(order.id).slice(0, 4).toUpperCase()}`;
      const fName = order.franchise?.name || "the franchise";
      const reason = String(order.notes || "").split("Cancelled: ")[1];
      const steps: Record<string, { type: Notification["type"]; hq?: [string, string]; branch: [string, string]; branchLink?: string }> = {
        APPROVED: { type: "info", branch: ["Order Approved by HQ", `HQ approved ${foNumber} and is preparing it.`] },
        IN_PRODUCTION: { type: "info", branch: ["Order In Production", `HQ has started production for ${foNumber}.`] },
        DISPATCHED: { type: "warning", branch: ["Stock Dispatched from HQ", `Goods are on the way for ${foNumber}. Confirm receipt when they arrive.`], branchLink: "/purchases/inward" },
        DELIVERED: { type: "success", hq: [`Stock Received at ${fName}`, `${foNumber} is delivered and added to the stock of ${fName}.`], branch: ["Stock Received", `${foNumber} has been added to your branch stock.`], branchLink: "/franchise/stock" },
        CANCELLED: { type: "warning", hq: [`Order Cancelled: ${fName}`, `${foNumber} was cancelled.${reason ? ` Reason: ${reason}` : ""}`], branch: ["Order Cancelled", `${foNumber} was cancelled.${reason ? ` Reason: ${reason}` : ""}`] },
      };
      tellStep(`fo-${order.id}-${order.status}`, steps[order.status], ordFid, `/franchise-orders?id=${order.id}`);
      window.dispatchEvent(new CustomEvent("erp:refresh-franchise-orders"));
      if (order.status === "CANCELLED") window.dispatchEvent(new CustomEvent("erp:refresh-finished-goods"));
    });

    // A branch paid HQ: HQ hears of the payment, the branch hears when HQ has it.
    newSocket.on("franchise-payment", (p: any) => {
      const fName = p.franchise?.name || "Franchise";
      const amount = formatCurrency(Number(p.amount) || 0);
      const on = p.number ? ` for ${p.number}` : "";
      const steps: Record<string, { type: Notification["type"]; hq?: [string, string]; branch?: [string, string] }> = {
        PAID: { type: "success", hq: [`Payment from ${fName}: ${amount}`, `${fName} paid ${amount}${on}. Press Mark Payment to confirm you received it.`] },
        ONLINE: { type: "success", hq: [`Online payment from ${fName}: ${amount}`, `${fName} paid ${amount} online${on}. Already received, nothing to confirm.`] },
        RECEIVED: { type: "success", branch: [`HQ received ${amount}`, `HQ confirmed your payment of ${amount}${on}.`] },
      };
      const search = String(p.number || "").startsWith("FO-") ? `?search=${encodeURIComponent(p.number)}` : "";
      tellStep(`fpay-${p.id}-${p.step}`, steps[p.step], p.franchiseId, `/franchise-orders${search}`);
      window.dispatchEvent(new CustomEvent("erp:refresh-franchise-orders"));
    });

    // Goods sold to a branch on a sale invoice travel on a delivery challan.
    newSocket.on("franchise-challan-updated", (challan: any) => {
      const fName = challan.franchise?.name || "the franchise";
      const dc = challan.challanNumber;
      const steps: Record<string, any> = {
        IN_TRANSIT: { type: "warning", branch: ["Stock Dispatched from HQ", `Goods are on the way on ${dc}. Confirm receipt when they arrive.`], branchLink: "/purchases/inward" },
        CLOSED: { type: "success", hq: [`Stock Received at ${fName}`, `${dc} is delivered and added to the stock of ${fName}.`], branch: ["Stock Received", `${dc} has been added to your branch stock.`], branchLink: "/franchise/stock" },
      };
      tellStep(`dc-${challan.id}-${challan.status}`, steps[challan.status], challan.franchiseId, "/sales/delivery-challan");
      window.dispatchEvent(new CustomEvent("erp:refresh-franchise-orders"));
    });

    newSocket.on("supply-order:delivery-issue", (order: any) => {
      const ordFid = order.franchiseId || order.franchise?.id;
      const foNumber = order.orderNumber || `FO-${String(order.id).slice(0, 4).toUpperCase()}`;
      const fName = order.franchise?.name || "Franchise";

      if (isSuperAdmin) {
        addNotification({
          type: "alert",
          title: `Delivery Discrepancy Reported from ${fName}`,
          message: `Damaged or missing stock reported on order ${foNumber}. Discrepancy resolution required.`,
          link: `/franchise-orders?id=${order.id}`,
          targetRole: "SUPER_ADMIN",
          franchiseId: ordFid,
        });
      } else if (userFranchiseId && ordFid === userFranchiseId) {
        addNotification({
          type: "alert",
          title: "Delivery Discrepancy Recorded",
          message: `Your damaged/missing stock report for ${foNumber} has been sent to HQ for reconciliation.`,
          link: `/franchise-orders?id=${order.id}`,
          targetRole: "FRANCHISE",
          targetFranchiseId: ordFid,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-franchise-orders"));
    });

    // ─── Local Immediate Cancellation & Review Listeners ────────
    const handleLocalOrderCancelled = (e: any) => {
      const detail = e.detail;
      if (!detail) return;
      const fName = detail.franchiseName || "Franchise";
      const foNumber = detail.orderNumber || "Order";
      const summary = detail.productSummary || "Stock items";
      const reason = detail.reason || "Cancelled by admin";
      const link = `/franchise-orders?id=${detail.id}`;

      if (isSuperAdmin && firstTime(`fo-${detail.id}-CANCELLED`)) {
        addNotification({
          type: "warning",
          title: `Pending Order Cancelled by ${fName}`,
          message: `${foNumber} · ${summary}\nReason: ${reason}`,
          link,
          targetRole: "SUPER_ADMIN",
          franchiseId: detail.franchiseId,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-franchise-orders"));
      window.dispatchEvent(new CustomEvent("erp:refresh-finished-goods"));
    };

    const handleLocalCancellationRequested = (e: any) => {
      const detail = e.detail;
      if (!detail) return;
      const fName = detail.franchiseName || "Franchise";
      const foNumber = detail.orderNumber || "Order";
      const summary = detail.productSummary || "Stock items";
      const reason = detail.reason || "Requested by franchise";
      const link = `/franchise-orders?id=${detail.id}&view=cancellation`;

      if (isSuperAdmin) {
        addNotification({
          type: "alert",
          title: `Cancellation Requested by ${fName}`,
          message: `${foNumber} · ${summary}\nReason: ${reason}`,
          link,
          targetRole: "SUPER_ADMIN",
          franchiseId: detail.franchiseId,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-franchise-orders"));
    };

    const handleLocalCancellationApproved = (e: any) => {
      const detail = e.detail;
      if (!detail) return;
      const foNumber = detail.orderNumber || "Order";
      const link = `/franchise-orders?id=${detail.id}`;

      if (isSuperAdmin && firstTime(`fo-${detail.id}-CANCELLED`)) {
        addNotification({
          type: "success",
          title: "Order Cancellation Approved",
          message: `Cancellation approved for ${foNumber}. Stock released.`,
          link,
          targetRole: "SUPER_ADMIN",
          franchiseId: detail.franchiseId,
        });
      } else if (userFranchiseId && detail.franchiseId === userFranchiseId) {
        addNotification({
          type: "success",
          title: "Cancellation Approved by HQ",
          message: `HQ has approved cancellation for ${foNumber}. Reserved stock has been released.`,
          link,
          targetRole: "FRANCHISE",
          targetFranchiseId: detail.franchiseId,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-franchise-orders"));
      window.dispatchEvent(new CustomEvent("erp:refresh-finished-goods"));
    };

    const handleLocalCancellationRejected = (e: any) => {
      const detail = e.detail;
      if (!detail) return;
      const foNumber = detail.orderNumber || "Order";
      const link = `/franchise-orders?id=${detail.id}`;

      if (isSuperAdmin) {
        addNotification({
          type: "info",
          title: "Cancellation Request Rejected",
          message: `Cancellation rejected for ${foNumber}. Order workflow resumed.`,
          link,
          targetRole: "SUPER_ADMIN",
          franchiseId: detail.franchiseId,
        });
      } else if (userFranchiseId && detail.franchiseId === userFranchiseId) {
        addNotification({
          type: "alert",
          title: "Cancellation Request Rejected by HQ",
          message: `HQ has rejected your cancellation request for ${foNumber}. Order will continue processing.`,
          link,
          targetRole: "FRANCHISE",
          targetFranchiseId: detail.franchiseId,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-franchise-orders"));
    };

    window.addEventListener("erp:notify-order-cancelled", handleLocalOrderCancelled);
    window.addEventListener("erp:notify-cancellation-requested", handleLocalCancellationRequested);
    window.addEventListener("erp:notify-cancellation-approved", handleLocalCancellationApproved);
    window.addEventListener("erp:notify-cancellation-rejected", handleLocalCancellationRejected);

    newSocket.on("supply-order:cancellation-requested", (order: any) => {
      const ordFid = order.franchiseId || order.franchise?.id;
      const foNumber = order.orderNumber || `FO-${String(order.id).slice(0, 4).toUpperCase()}`;
      const fName = order.franchise?.name || "Franchise";
      const summary = getProductSummary(order);
      const reason = order.cancellationRequest?.reasonCode || "Requested by franchise";

      if (isSuperAdmin) {
        addNotification({
          type: "alert",
          title: `Cancellation Requested by ${fName}`,
          message: `${foNumber} · ${summary}\nReason: ${reason}`,
          link: `/franchise-orders?id=${order.id}&view=cancellation`,
          targetRole: "SUPER_ADMIN",
          franchiseId: ordFid,
        });
      }
      window.dispatchEvent(new CustomEvent("erp:refresh-franchise-orders"));
    });

    return () => {
      window.removeEventListener("erp:notify-stock-request", handleLocalStockRequest);
      window.removeEventListener("erp:notify-order-cancelled", handleLocalOrderCancelled);
      window.removeEventListener("erp:notify-cancellation-requested", handleLocalCancellationRequested);
      window.removeEventListener("erp:notify-cancellation-approved", handleLocalCancellationApproved);
      window.removeEventListener("erp:notify-cancellation-rejected", handleLocalCancellationRejected);
      newSocket.close();
    };
  }, [user, addNotification]);

  const markAsRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const removeNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const unreadCount = useMemo(
    () => notifications.reduce((count, notification) => count + (notification.read ? 0 : 1), 0),
    [notifications]
  );
  const value = useMemo(() => ({
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    removeNotification,
    addNotification,
  }), [notifications, unreadCount, markAsRead, markAllAsRead, removeNotification, addNotification]);

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotification() {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error("useNotification must be used within a NotificationProvider");
  }
  return context;
}
