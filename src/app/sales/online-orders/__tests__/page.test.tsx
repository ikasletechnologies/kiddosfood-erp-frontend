import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api/base', () => ({ default: { get, post } }));

import { ToastProvider } from '@/context/ToastContext';
import OnlineOrdersPage from '../page';

const order = (extra: object = {}) => ({
  id: 'o1', orderNumber: 'KF-2026-0001', status: 'NEW', customerName: 'Anu', customerPhone: '9000000001', customerEmail: null,
  address: { name: 'Anu', city: 'Coimbatore' }, subtotal: 200, discount: 10, deliveryFee: 40, total: 230, paymentRef: 'pay_1', notes: null,
  courierName: null, trackingNumber: null, problem: null, seenAt: '2026-12-19T06:05:00.000Z', erpOrderId: null, invoiceNum: null, syncError: null,
  placedAt: '2026-12-19T06:00:00.000Z', packedAt: null, shippedAt: null, deliveredAt: null, cancelledAt: null,
  items: [{ id: 'i1', sku: 'SKU-1', name: 'Ragi mix', quantity: 2, unitPrice: 100, productId: 'p1' }], ...extra,
});
const answer = (o: object, extra: object = {}) => ({
  data: { orders: [o], total: 1, page: 1, pages: 1, counts: { NEW: 1 }, connected: true, lastStockSync: { at: '2026-12-19T06:00:00.000Z', unlinked: [] }, accounts: [{ id: 'a1', name: 'HDFC' }, { id: 'a2', name: 'SBI' }], ...extra },
});
const open = async () => {
  render(<ToastProvider><OnlineOrdersPage /></ToastProvider>);
  fireEvent.click(await screen.findByText('KF-2026-0001'));
};

describe('Website Orders', () => {
  beforeEach(() => { get.mockReset(); post.mockReset(); post.mockResolvedValue({ data: {} }); });

  it('marks a listed order as seen only while the tab is in front', async () => {
    const tab = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const seen = vi.fn();
    window.addEventListener('erp:website-orders-seen', seen);
    get.mockResolvedValue(answer(order({ seenAt: null })));
    render(<ToastProvider><OnlineOrdersPage /></ToastProvider>);
    await screen.findByText('KF-2026-0001');
    expect(post).not.toHaveBeenCalled();
    tab.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/online-orders/seen', { ids: ['o1'] }));
    await waitFor(() => expect(seen).toHaveBeenCalledTimes(1));
    window.removeEventListener('erp:website-orders-seen', seen);
    tab.mockRestore();
  });

  it('packs a new order', async () => {
    get.mockResolvedValue(answer(order()));
    await open();
    fireEvent.click(await screen.findByText('Mark as packed'));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/online-orders/o1/pack', undefined));
  });

  it('ships only after a bank account is chosen, with the tracking number', async () => {
    get.mockResolvedValue(answer(order({ status: 'PACKED' })));
    await open();
    fireEvent.click(await screen.findByText('Ship and make invoice'));
    const send = await screen.findByRole('button', { name: /Ship and make invoice/ });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Tracking number (optional)'), { target: { value: 'T1' } });
    fireEvent.change(screen.getByLabelText('Online payment goes to'), { target: { value: 'a2' } });
    fireEvent.click(send);
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/online-orders/o1/ship', { courierName: '', trackingNumber: 'T1', accountId: 'a2' }));
  });

  it('shows what stops an order and offers to check again instead of packing', async () => {
    get.mockResolvedValue(answer(order({ problem: 'No HQ stock item with SKU SKU-1.' })));
    await open();
    expect(await screen.findByText('No HQ stock item with SKU SKU-1.')).toBeTruthy();
    expect(screen.queryByText('Mark as packed')).toBeNull();
    fireEvent.click(screen.getByText('Check again'));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/api/online-orders/o1/recheck', undefined));
  });

  it('asks before refunding, and shows why a refund failed', async () => {
    get.mockResolvedValue(answer(order()));
    post.mockRejectedValue({ response: { data: { error: 'Refund failed' } } });
    await open();
    fireEvent.click(await screen.findByText('Cancel and refund'));
    expect(post).not.toHaveBeenCalled();
    const footer = (await screen.findByText('Keep the order')).parentElement!;
    fireEvent.click(within(footer).getByText('Cancel and refund'));
    expect(await screen.findByText('Refund failed')).toBeTruthy();
  });

  it('a failed load is not shown as "no orders", and unlinked products are listed', async () => {
    get.mockRejectedValueOnce(new Error('down')).mockResolvedValue(answer(order(), { lastStockSync: { at: '2026-12-19T06:00:00.000Z', unlinked: ['Combo pack (no SKU)'] } }));
    render(<ToastProvider><OnlineOrdersPage /></ToastProvider>);
    fireEvent.click(await screen.findByText('Retry'));
    expect(await screen.findByText('Combo pack (no SKU)')).toBeTruthy();
    expect(screen.queryByText('No website orders found')).toBeNull();
  });
});
