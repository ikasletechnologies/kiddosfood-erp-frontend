import api from './base';

export type OnlineOrderStatus = 'NEW' | 'PACKED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export interface OnlineOrder {
  id: string;
  orderNumber: string;
  status: OnlineOrderStatus;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  address: Record<string, string>;
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  paymentRef: string | null;
  notes: string | null;
  courierName: string | null;
  trackingNumber: string | null;
  /** What stops the order: unknown SKU, not enough stock, cancelled after shipping. */
  problem: string | null;
  erpOrderId: string | null;
  invoiceNum: string | null;
  /** Set while the website has not heard the latest status. */
  syncError: string | null;
  placedAt: string;
  packedAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  items: { id: string; sku: string | null; name: string; quantity: number; unitPrice: number; productId: string | null }[];
}

export interface OnlineOrderList {
  orders: OnlineOrder[];
  total: number;
  page: number;
  pages: number;
  counts: Partial<Record<OnlineOrderStatus | 'PROBLEM', number>>;
  connected: boolean;
  lastStockSync: { at: string; unlinked: string[] } | null;
  accounts: { id: string; name: string }[];
}

const action = (id: string, name: string, body?: object) => api.post(`/api/online-orders/${id}/${name}`, body);

export const onlineOrdersApi = {
  list: (params: { status?: string; search?: string; page?: number }) => api.get<OnlineOrderList>('/api/online-orders', { params }),
  recheck: (id: string) => action(id, 'recheck'),
  pack: (id: string) => action(id, 'pack'),
  ship: (id: string, body: { courierName?: string; trackingNumber?: string; accountId?: string }) => action(id, 'ship', body),
  deliver: (id: string) => action(id, 'deliver'),
  cancel: (id: string) => action(id, 'cancel'),
  syncStock: () => api.post('/api/online-orders/sync-stock'),
};
