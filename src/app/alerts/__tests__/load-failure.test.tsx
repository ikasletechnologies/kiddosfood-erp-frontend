import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

// ERP-07 (dead order link) and ERP-08 (failure shown as "All Clear").
const mocks = vi.hoisted(() => ({ alerts: vi.fn(), summary: vi.fn(), user: { id: 'u', role: 'SUPER_ADMIN' } }));
vi.mock('@/lib/api', () => ({ alertsApi: { getAlerts: mocks.alerts, getSummary: mocks.summary }, inventoryApi: {}, franchiseOrdersApi: {} }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }));
import Page from '../page';
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const orderAlert = { id: 'a1', type: 'ORDER', severity: 'WARNING', title: 'Order pending', message: 'FO-001 waits', isRead: false, createdAt: '2026-12-01T10:00:00Z' };

it('never says All Clear when alerts could not be loaded, and keeps the last ones after a failed refresh', async () => {
  mocks.alerts.mockRejectedValue(new Error('down'));
  mocks.summary.mockRejectedValue(new Error('down'));
  render(<Page />);
  expect(await screen.findByText(/Alerts are unavailable right now/)).toBeVisible();
  expect(screen.queryByText(/All Clear/)).not.toBeInTheDocument();

  mocks.alerts.mockResolvedValue({ data: { data: [orderAlert] } });
  fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
  expect(await screen.findByText('Order pending')).toBeVisible();
  expect(screen.getByRole('link', { name: 'View Details' })).toHaveAttribute('href', '/franchise-orders');

  mocks.alerts.mockRejectedValue(new Error('down'));
  fireEvent.click(screen.getByTitle('Refresh alerts'));
  expect(await screen.findByText(/Showing the last alerts that loaded/)).toBeVisible();
  expect(screen.getByText('Order pending')).toBeVisible();
});
