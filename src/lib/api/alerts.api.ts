import api from './base';

export interface AlertFilters {
  type?: string;
  severity?: string;
  isRead?: boolean;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
  franchiseId?: string;
}

export const alertsApi = {
  getAlerts: (params?: AlertFilters) => api.get('/api/alerts', { params }),
  getSummary: (params?: { franchiseId?: string }) => api.get('/api/alerts/summary', { params }),
  markAsRead: (id: string) => api.patch(`/api/alerts/${id}/read`),
  markAllAsRead: (params?: { franchiseId?: string }) => api.post('/api/alerts/mark-all-read', params),
  reconcile: (params?: { franchiseId?: string }) => api.post('/api/alerts/reconcile', null, { params }),
};
