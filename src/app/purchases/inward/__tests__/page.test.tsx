import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), post: vi.fn() }));
vi.mock('@/lib/api/base', () => ({ default: { get: mocks.get, patch: mocks.patch, post: mocks.post } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'FRANCHISE_ADMIN', franchiseId: 'b1' } }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
import IncomingStockPage from '../page';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('lists invoice challans beside franchise orders and receives each the right way', async () => {
  mocks.patch.mockResolvedValue({}); mocks.post.mockResolvedValue({});
  mocks.get.mockImplementation(async (url: string) => ({ data: url.includes('incoming-challans')
    ? [{ id: 'd1', challanNumber: 'DC-7', status: 'IN_TRANSIT', invoiceNum: 'INV-2026-0009', challanDate: '2026-12-20', updatedAt: '2026-12-22T00:00:00Z', totalAmount: 294, franchise: { name: 'Salem' }, items: [{ productName: 'Idli Podi', quantity: 4 }] },
       { id: 'd0', challanNumber: 'DC-6', status: 'CLOSED', updatedAt: '2026-12-21T00:00:00Z', totalAmount: 10, items: [] }]
    : [{ id: 'o1', orderNumber: 'FO-1', status: 'DISPATCHED', updatedAt: '2026-12-21T00:00:00Z', totalAmount: 100, items: [] }] }));
  render(<IncomingStockPage />);
  expect(await screen.findByText('DC-7')).toBeInTheDocument();
  expect(screen.getByText('Idli Podi × 4')).toBeInTheDocument();
  expect(screen.getByText(/INV-2026-0009/)).toBeInTheDocument();
  expect(screen.getByText('DC-6').closest('div')!.parentElement).toHaveTextContent('RECEIVED');

  fireEvent.click(screen.getAllByText('Confirm Receipt')[0]);
  await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/api/sales/delivery-challans/d1/deliver', {}));
  expect(mocks.patch).not.toHaveBeenCalled();
  await screen.findByText('FO-1');
  fireEvent.click(screen.getAllByText('Confirm Receipt')[1]);
  await waitFor(() => expect(mocks.patch).toHaveBeenCalledWith('/api/franchise-orders/o1/status', { status: 'DELIVERED' }));
});
