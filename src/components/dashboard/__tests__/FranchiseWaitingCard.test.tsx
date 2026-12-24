import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/api/base', () => ({ default: { get: mocks.get } }));
import FranchiseWaitingCard from '../FranchiseWaitingCard';

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const request = { kind: 'REQUEST', id: 'r1', number: 'FPR-2026-AB12', franchise: 'Salem', createdAt: '2026-12-23T05:00:00Z', items: [{ name: 'Idli Podi', quantity: 20 }, { name: 'Alli', quantity: 5 }] };

it('stays hidden until a request arrives, then lists it, and hides again once decided', async () => {
  mocks.get.mockResolvedValue({ data: { requests: 0, orders: 0, latest: [] } });
  const { container } = render(<FranchiseWaitingCard />);
  await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/api/franchise/waiting-for-hq'));
  expect(container).toBeEmptyDOMElement();

  mocks.get.mockResolvedValue({ data: { requests: 2, orders: 0, latest: [request] } });
  act(() => { window.dispatchEvent(new CustomEvent('erp:refresh-product-requests')); });
  expect((await screen.findByText('Salem')).closest('a')).toHaveAttribute('href', '/franchise/requests?id=r1');
  expect(screen.getByText(/Idli Podi × 20 \(\+1 more\) · FPR-2026-AB12/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Product Requests\s*2/ })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Franchise Orders/ })).not.toBeInTheDocument();

  mocks.get.mockRejectedValueOnce(new Error('down'));
  await act(async () => { window.dispatchEvent(new CustomEvent('erp:refresh-franchise-orders')); });
  expect(screen.getByText('Salem')).toBeInTheDocument();

  mocks.get.mockResolvedValue({ data: { requests: 0, orders: 0, latest: [] } });
  await act(async () => { window.dispatchEvent(new CustomEvent('erp:refresh-franchise-orders')); });
  expect(container).toBeEmptyDOMElement();
});

it('lists a branch payment HQ has to confirm', async () => {
  mocks.get.mockResolvedValue({ data: { requests: 0, orders: 0, payments: 1, latest: [{ kind: 'PAYMENT', id: 'o1', number: 'FO-1', franchise: 'Salem', createdAt: '2026-12-24T05:00:00Z', amount: 1500, items: [] }] } });
  render(<FranchiseWaitingCard />);
  expect((await screen.findByText('Salem')).closest('a')).toHaveAttribute('href', '/franchise-orders?search=FO-1');
  expect(screen.getByText(/Paid ₹1,500.00, confirm receipt · FO-1/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Payments to confirm\s*1/ })).toBeInTheDocument();
});
