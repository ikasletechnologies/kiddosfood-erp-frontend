import api from './base';

// --- Billing & POS ---
export const posApi = {
  checkout: (data: any) => api.post('/api/orders/checkout', data),
  getOrders: (params: any = {}) => api.get('/api/orders', { params }),
  getOrderById: (id: string) => api.get(`/api/orders/${id}`),
  getInvoice: (orderId: string) => api.get(`/api/invoices/${orderId}`),
  updateStatus: (id: string, status: string) => api.patch(`/api/orders/${id}/status`, { status }),
  addPayment: (id: string, data: any) => api.post(`/api/orders/${id}/pay`, data),
  // Estimated bill profit/loss — server re-prices exactly as checkout; read-only.
  estimateProfit: (data: { franchiseId?: string | null; partyType?: string; partyId?: string; items: Array<{ productId: string; quantity: number; unit?: string; discountPerUnit?: number }>; manualDiscount?: number }) =>
    api.post('/api/pos/profitability', data),
};

// --- POS Day Closing / Settlement ---
export const posSettlementApi = {
  getToday: (params: any = {}) => api.get('/api/pos/settlement/today', { params }),
  getLatest: (params: any = {}) => api.get('/api/pos/settlement/latest', { params }),
  // Live, server-computed totals (Order + Payment tables) for the open
  // business day — the same numbers closeDay validates against.
  getSummary: (params: any = {}) => api.get('/api/pos/settlement/summary', { params }),
  closeDay: (data: any = {}) => api.post('/api/pos/settlement/close', data),
};

// --- Sales Module (Quotations, Orders, Returns) ---
export const salesApi = {
  // Estimated Sales Order profit/loss — server re-prices exactly as saving; read-only.
  estimateOrderProfit: (data: { items: any[]; discountAmount?: number; partyType?: string; partyId?: string }) => api.post("/api/sales/orders/profitability", data),
  getQuotations: (params?: any) => api.get('/api/sales/quotations', { params }),
  createQuotation: (data: any) => api.post('/api/sales/quotations', data),
  getQuotationById: (id: string) => api.get(`/api/sales/quotations/${id}`),
  updateQuotation: (id: string, data: any) => api.patch(`/api/sales/quotations/${id}`, data),
  convertQuotation: (id: string) => api.post(`/api/sales/quotations/${id}/convert`),
  convertToSale: (id: string, payload?: any) => api.post(`/api/sales/quotations/${id}/convert-to-sale`, payload),
  convertToSalesOrder: (id: string, payload?: any) => api.post(`/api/sales/quotations/${id}/convert-to-sales-order`, payload),

  getSalesOrders: (params?: any) => api.get('/api/sales/orders', { params }),
  getSalesOrderById: (id: string) => api.get(`/api/sales/orders/${id}`),
  createSalesOrder: (data: any) => api.post('/api/sales/orders', data),
  updateSalesOrder: (id: string, data: any) => api.patch(`/api/sales/orders/${id}`, data),

  getDeliveryChallans: (params?: any) => api.get('/api/sales/delivery-challans', { params }),
  getDeliveryChallanPrefill: (orderId: string) => api.get(`/api/sales/delivery-challans/prefill-from-invoice/${orderId}`),
  getDeliveryChallanById: (id: string) => api.get(`/api/sales/delivery-challans/${id}`),
  createDeliveryChallan: (data: any) => api.post('/api/sales/delivery-challans', data),
  updateDeliveryChallan: (id: string, data: any) => api.patch(`/api/sales/delivery-challans/${id}`, data),
  deleteDeliveryChallan: (id: string) => api.delete(`/api/sales/delivery-challans/${id}`),
  markDeliveryChallanDelivered: (id: string, data: { receivedBy?: string; deliveredAt?: string; podReference?: string }) =>
    api.post(`/api/sales/delivery-challans/${id}/deliver`, data),
  convertDeliveryChallanToSale: (id: string) => api.post(`/api/sales/delivery-challans/${id}/convert-to-sale`),

  /** Goods of a sale invoice on their way to a branch, and the ones it received lately. */
  getIncomingChallans: () => api.get('/api/sales/incoming-challans'),
  getTransitStock: () => api.get('/api/sales/transit-stock'),
  getDispatchTracking: (params?: { status?: string }) => api.get('/api/sales/dispatch-tracking', { params }),

  getDeliveryChallanReturns: (params?: { challanId?: string }) => api.get('/api/sales/delivery-challan-returns', { params }),
  createDeliveryChallanReturn: (data: any) => api.post('/api/sales/delivery-challan-returns', data),
  receiveDeliveryChallanReturn: (id: string, itemConditions: Array<{ returnItemId: string; condition: string }>) =>
    api.post(`/api/sales/delivery-challan-returns/${id}/receive`, { itemConditions }),


  getReturns: (params?: any) => api.get('/api/sales/returns', { params }),
  createReturn: (data: any) => api.post('/api/sales/returns', data),
  previewReturn: (data: any) => api.post('/api/sales/returns/preview', data),
  updateReturnStatus: (id: string, status: string, approvedBy?: string) => 
    api.patch(`/api/sales/returns/${id}`, { status, approvedBy }),
  refundReturn: (id: string, data: { refundMethod?: string; accountId?: string; method?: string }) =>
    api.post(`/api/sales/returns/${id}/refund`, data),
  
  getAnalytics: (params?: any) => api.get('/api/sales/analytics', { params }),

  getInvoices: (params?: any) => api.get('/api/sales/invoices', { params }),
  getInvoiceById: (id: string) => api.get(`/api/sales/invoices/${id}`),
  cancelInvoice: (id: string) => api.post(`/api/sales/invoices/${id}/cancel`),
  getInvoiceForEdit: (id: string) => api.get(`/api/sales/invoices/${id}/edit`),
  previewInvoiceEdit: (id: string, data: any) => api.post(`/api/sales/invoices/${id}/edit-preview`, data),
  updateInvoice: (id: string, data: any) => api.put(`/api/sales/invoices/${id}`, data),
};

// --- Production > Set Price (finished-goods lot pricing) and lot selection ---
export const lotPricingApi = {
  listLots: (params?: { search?: string; category?: string; status?: string; warehouseId?: string; from?: string; to?: string; location?: string; includeEmpty?: boolean; sku?: string }) =>
    api.get('/api/sales/set-price/lots', { params }),
  getLot: (id: string) => api.get(`/api/sales/set-price/lots/${id}`),
  // Set Price: one row per finished product SKU with its Customer / Dealer /
  // Franchise prices (stored excl. GST; may be entered incl. GST).
  listProducts: (params?: { search?: string; category?: string; status?: string; warehouseId?: string; productId?: string; location?: string; inStock?: boolean }) =>
    api.get('/api/sales/set-price/products', { params }),
  getProduct: (id: string) => api.get(`/api/sales/set-price/products/${id}`),
  setProductPrices: (id: string, data: {
    customerPrice?: number | null; dealerPrice?: number | null; franchisePrice?: number | null;
    upcountryFranchisePrice?: number | null; mrp?: number | null; whiteLabelCost?: number | null;
    taxInclusive: boolean; taxPercent?: 0 | 5 | 12 | 18 | 28 | 40; reason?: string; acknowledgeBelowCost?: boolean;
    expected?: Partial<Record<"customerPrice" | "dealerPrice" | "franchisePrice" | "upcountryFranchisePrice" | "mrp" | "whiteLabelCost", number | null>>;
  }) => api.put(`/api/sales/set-price/products/${id}/prices`, data),
  // Eligible lots of one product for a sale. scope "HQ" = Estimate / Sales
  // Order / Proforma (HQ stock); otherwise the seller branch (POS / invoice).
  saleLotOptions: (params: { productId: string; franchiseId?: string | null; scope?: 'HQ' }) =>
    api.get('/api/sales/lot-options', { params }),
};

// --- Drafts Management ---
export const draftsApi = {
  getDrafts: (type: string) => api.get('/api/drafts', { params: { type } }),
  saveDraft: (data: any) => api.post('/api/drafts', data),
  deleteDraft: (id: string) => api.delete(`/api/drafts/${id}`),
};

// --- Customer Management ---
export const customersApi = {
  getAll: (params: any = {}) => api.get('/api/customers', { params }),
  getById: (id: string) => api.get(`/api/customers/${id}`),
  search: (query: string) => api.get(`/api/customers`, { params: { search: query } }),
  create: (data: any) => api.post('/api/customers', data),
  update: (id: string, data: any) => api.patch(`/api/customers/${id}`, data),
  delete: (id: string) => api.delete(`/api/customers/${id}`),
  getLedgerSummary: (params: any = {}) => api.get('/api/customers/ledger-summary', { params }),
  getItems: (id: string) => api.get(`/api/customers/${id}/items`),
};

// External B2B reseller master — distinct from Customer, franchise-scoped
// server-side (SUPER_ADMIN may pass franchiseId to target a specific
// franchise's dealers; FRANCHISE_ADMIN is always forced to their own).
export const dealersApi = {
  getAll: (params: { franchiseId?: string } = {}) => api.get('/api/dealers', { params }),
  getById: (id: string) => api.get(`/api/dealers/${id}`),
  create: (data: any) => api.post('/api/dealers', data),
  update: (id: string, data: any) => api.patch(`/api/dealers/${id}`, data),
  delete: (id: string) => api.delete(`/api/dealers/${id}`),
  getTransactions: (id: string) => api.get(`/api/dealers/${id}/transactions`),
  getItems: (id: string) => api.get(`/api/dealers/${id}/items`),
};

// --- Logistics & Transfers (Internal) ---
export const logisticsApi = {
  getRequests: (params: any = {}) => api.get('/api/logistics/requests', { params }),
  createRequest: (data: any) => api.post('/api/logistics/requests', data),
  approveRequest: (id: string, approvedItems: any[]) => 
    api.patch(`/api/logistics/requests/${id}/approve`, { approvedItems }),
  
  getTransfers: (params: any = {}) => api.get('/api/logistics/transfers', { params }),
  initiateTransfer: (data: any) => api.post('/api/logistics/transfers', data),
  dispatchTransfer: (id: string) => api.patch(`/api/logistics/transfers/${id}/dispatch`),
  completeTransfer: (id: string, received: Record<string, number>) => api.patch(`/api/logistics/transfers/${id}/complete`, { received }),
  getInTransit: (params: any = {}) => api.get('/api/logistics/transfers/in-transit', { params }),
};
