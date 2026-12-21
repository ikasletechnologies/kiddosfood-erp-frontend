import { render, screen, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api/base', () => ({ default: { get } }));

import WebsiteDashboardPage from '../page';

const answer = { data: {
  stats: { totalOrders: 7, monthOrders: 3, orderGrowth: 1, totalCustomers: 5, newCustomers: 2, totalProducts: 12, lowStockProducts: 4, totalRevenue: '1230.50', monthRevenue: '230.50', revenueGrowth: '0' },
  recentOrders: [{ id: 'o1', orderNumber: 'KF-1', status: 'PENDING', paymentStatus: 'PENDING', total: 230.5, createdAt: '2026-12-19T06:00:00.000Z', customerName: 'Anu' }],
  topProducts: [{ id: 'p1', name: 'Ragi mix', totalSold: 9 }],
  ordersByStatus: [{ status: 'PENDING', count: 7 }],
} };

describe('Website Dashboard', () => {
  beforeEach(() => get.mockReset());

  it('shows the website numbers, orders and products', async () => {
    get.mockResolvedValue(answer);
    render(<WebsiteDashboardPage />);
    expect(await screen.findByText('₹1,230.50')).toBeTruthy();
    expect(screen.getByText('4 low on stock')).toBeTruthy();
    expect(screen.getByText('KF-1')).toBeTruthy();
    expect(screen.getByText('Pending (not paid)')).toBeTruthy();
    expect(screen.getByText('9 sold')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/api/online-orders/dashboard');
  });

  it('says why it failed instead of showing zeros, and loads on a retry', async () => {
    get.mockRejectedValueOnce({ response: { data: { error: 'The online store could not be reached. Please try again.' } } });
    render(<WebsiteDashboardPage />);
    expect((await screen.findByRole('alert')).textContent).toContain('could not be reached');
    expect(screen.queryByText('Paid revenue')).toBeNull();
    get.mockResolvedValue(answer);
    fireEvent.click(screen.getByText('Try again'));
    expect(await screen.findByText('₹1,230.50')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
