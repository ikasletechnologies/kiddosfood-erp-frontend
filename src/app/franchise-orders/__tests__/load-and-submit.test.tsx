import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Page from '../page';

// ERP-01 (one failed source hid the others) and ERP-17 (duplicate orders).
const mocks = vi.hoisted(() => ({ user: { role: 'FRANCHISE_ADMIN', franchiseId: 'f1' }, get: vi.fn(), post: vi.fn() }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/api', () => ({ default: { get: mocks.get, post: mocks.post }, franchiseOrdersApi: {}, franchiseProductRequestsApi: {}, accountsApi: {} }));
vi.mock('@/components/documents/GSTInvoice', () => ({ default: () => null }));

const order = { id: 'a', orderNumber: 'FO-001', franchiseId: 'f1', franchise: { id: 'f1', name: 'Main', location: 'CBE' }, createdAt: '2026-10-28', status: 'PENDING', totalAmount: 100, items: [] };
const product = { id: 'p1', name: 'Mango Pickle', sku: 'MP1', unit: 'PC', isActive: true, price: 10, currentStock: 50 };
let down: string[] = [];

beforeEach(() => {
  down = [];
  mocks.get.mockImplementation(async (url: string) => {
    if (down.some(d => url.startsWith(d))) throw new Error('server down');
    if (url === '/api/franchise-orders') return { data: [order] };
    if (url.startsWith('/api/products')) return { data: [product] };
    if (url === '/api/online-payments/config') return { data: { enabled: true, mode: 'test', webhook: true } };
    return { data: null };
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('keeps showing orders when only the product list fails, and names what failed', async () => {
  down = ['/api/products'];
  render(<Page />);
  expect(await screen.findByText('FO-001')).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent('Could not load: Product list');
});

it('does not claim there are no orders when the order list fails, and recovers on Retry', async () => {
  down = ['/api/franchise-orders'];
  render(<Page />);
  expect(await screen.findByText(/Orders are unavailable right now/)).toBeVisible();
  expect(screen.queryByText('No orders found.')).not.toBeInTheDocument();
  down = [];
  fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
  expect(await screen.findByText('FO-001')).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

const fillOrder = async () => {
  render(<Page />);
  await screen.findByText('FO-001');
  fireEvent.click(screen.getByRole('button', { name: /New Order/ }));
  const search = await screen.findByPlaceholderText(/product/i);
  fireEvent.focus(search);
  fireEvent.change(search, { target: { value: 'Mango' } });
  fireEvent.mouseDown(await screen.findByText(/Mango Pickle/));
  fireEvent.click(screen.getByText(/Mango Pickle/));
};

it('sends one order for a double click, and reuses the key when the answer was lost', async () => {
  await fillOrder();
  let failFirst: (e: Error) => void = () => {};
  mocks.post.mockImplementationOnce(() => new Promise((_, reject) => { failFirst = reject; }));
  const place = screen.getByRole('button', { name: 'Place Order (pay later)' });
  act(() => { place.click(); place.click(); });
  expect(mocks.post).toHaveBeenCalledTimes(1);
  await act(async () => { failFirst(new Error('Network Error')); });

  mocks.post.mockResolvedValue({ data: { id: 'n', orderNumber: 'FO-002' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Place Order (pay later)' }));
  await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2));
  const [first, retry] = mocks.post.mock.calls.map(c => c[1].idempotencyKey);
  expect(first).toBeTruthy();
  expect(retry).toBe(first);
});

it('Pay & Place Order: closing Razorpay places nothing, paying places the order', async () => {
  let checkout: any;
  (window as any).Razorpay = class { constructor(o: any) { checkout = o; } open() {} };
  mocks.post.mockImplementation(async (url: string) => {
    if (url === '/api/online-payments') return { data: { id: 'op1', status: 'CREATED', amount: 10, amountPaise: 1000, keyId: 'k', razorpayOrderId: 'order_1', description: 'New order to HQ' } };
    if (url.endsWith('/refresh')) return { data: { id: 'op1', status: 'CREATED', amount: 10 } };
    return { data: { id: 'op1', status: 'POSTED', amount: 10, resultId: 'n', resultNumber: 'FO-009' } };
  });
  try {
    await fillOrder();
    const pay = screen.getByRole('button', { name: 'Pay & Place Order' });
    await waitFor(() => expect(pay).toBeEnabled());
    fireEvent.click(pay);
    await waitFor(() => expect(checkout).toBeTruthy());
    await act(async () => { checkout.modal.ondismiss(); });
    expect(await screen.findByText(/Payment was not completed/)).toBeVisible();

    checkout = null;
    fireEvent.click(await screen.findByRole('button', { name: 'Pay & Place Order' }));
    await waitFor(() => expect(checkout).toBeTruthy());
    await act(async () => { checkout.handler({ razorpay_payment_id: 'pay_1', razorpay_signature: 'sig' }); });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Pay & Place Order' })).toBeNull());
    expect(mocks.post).toHaveBeenCalledWith('/api/online-payments/op1/confirm', { razorpayPaymentId: 'pay_1', razorpaySignature: 'sig' });
    expect(mocks.post.mock.calls.some(c => c[0] === '/api/franchise-orders')).toBe(false);
  } finally { delete (window as any).Razorpay; }
});
