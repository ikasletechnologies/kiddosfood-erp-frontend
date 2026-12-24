import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getOrders: vi.fn(),
  createReturn: vi.fn(async () => ({ data: { id: 'ret-1' } })),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  print: vi.fn((_html: string) => true),
  company: vi.fn(async (_id?: string) => ({ data: { name: 'Branch One', gstin: '33ABCDE1234F1Z5' } })),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'FRANCHISE_ADMIN', franchiseId: 'f1' } }) }));
vi.mock('@/lib/pos-receipt', async (real) => ({ ...(await real<any>()), printReceiptHtml: mocks.print }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/lib/api', () => ({
  posApi: {
    getOrders: mocks.getOrders,
  },
  settingsApi: { getCompanyProfile: mocks.company },
  salesApi: {
    createReturn: mocks.createReturn,
  },
}));

vi.mock('react-hot-toast', () => ({
  toast: {
    error: mocks.toastError,
    success: mocks.toastSuccess,
  },
}));

import Page from '../page';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const sampleOrders = [
  {
    id: 'ord-1',
    invoiceNum: 'POS-101',
    totalAmount: 250,
    subTotal: 250,
    taxAmount: 0,
    discountAmount: 0,
    orderType: 'TAKEAWAY',
    status: 'COMPLETED',
    createdAt: '2026-12-10T10:00:00Z',
    customer: { id: 'c1', name: 'Alice', phone: '9998887771' },
    orderItems: [{ productId: 'p1', product: { name: 'Masala Chai' }, quantity: 2, price: 125 }],
    payments: [{ paymentMode: 'UPI' }],
  },
  {
    id: 'ord-2',
    orderNumber: 'POS-102',
    totalAmount: 500,
    subTotal: 500,
    taxAmount: 0,
    discountAmount: 0,
    orderType: 'DINE_IN',
    status: 'COMPLETED',
    createdAt: '2026-12-11T10:00:00Z',
    customer: { id: 'c2', name: 'Bob', phone: '9998887772' },
    orderItems: [{ productId: 'p2', productName: 'Filter Coffee', quantity: 1, price: 500 }],
    payments: [{ paymentMode: 'CASH' }, { paymentMode: 'CARD' }],
  },
  {
    id: 'ord-3',
    orderNumber: 'POS-103',
    totalAmount: 300,
    subTotal: 300,
    taxAmount: 0,
    discountAmount: 0,
    orderType: 'COUNTER',
    status: 'COMPLETED',
    createdAt: '2026-12-12T10:00:00Z',
    customer: { id: 'c3', name: 'Charlie', phone: '9998887773' },
    orderItems: [{ productId: 'p3', productName: 'Samosa', quantity: 3, price: 100 }],
    payments: [],
  },
  {
    id: 'ord-4',
    orderNumber: 'POS-104',
    totalAmount: 200,
    subTotal: 200,
    taxAmount: 0,
    discountAmount: 0,
    orderType: 'COUNTER',
    status: 'COMPLETED',
    createdAt: '2026-12-13T10:00:00Z',
    customer: { id: 'c4', name: 'Dana', phone: '9998887774' },
    orderItems: [{ productId: 'p4', productName: 'Lassi', quantity: 2, price: 100 }],
    payments: [{ paymentMode: 'CASH' }, { paymentMode: 'CASH' }],
  },
];

it('normalises orderItems and payments into items and paymentMode, and submits returns', async () => {
  mocks.getOrders.mockResolvedValue({ data: sampleOrders });
  render(<Page />);

  expect(await screen.findByText('Alice')).toBeInTheDocument();
  expect(screen.getByText('UPI')).toBeInTheDocument();
  expect(screen.getByText('SPLIT')).toBeInTheDocument();
  expect(screen.getByText('CREDIT')).toBeInTheDocument();
  expect(screen.getByText('CASH')).toBeInTheDocument();

  // Select Alice's invoice and verify details panel uses normalised items & paymentMode
  fireEvent.click(screen.getByText('Alice'));
  expect(screen.getByText('Masala Chai')).toBeInTheDocument();
  expect(screen.getByText('₹125 × 2')).toBeInTheDocument();
  expect(screen.getAllByText('UPI').length).toBeGreaterThanOrEqual(2);

  // Open Return modal and submit a return
  fireEvent.click(screen.getByRole('button', { name: /Return/i }));
  expect(screen.getByText(/Sold qty: 2 · ₹125\/unit/)).toBeInTheDocument();

  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '1' } });
  fireEvent.change(screen.getByPlaceholderText(/Customer changed mind/i), {
    target: { value: 'Damaged' },
  });
  fireEvent.click(screen.getByRole('button', { name: /Submit Return/i }));

  await waitFor(() => expect(mocks.createReturn).toHaveBeenCalledTimes(1));
  expect(mocks.createReturn).toHaveBeenCalledWith({
    posOrderId: 'ord-1',
    customerId: 'c1',
    reason: 'Damaged',
    items: [
      {
        productId: 'p1',
        productName: 'Masala Chai',
        quantity: 1,
        rate: 125,
      },
    ],
  });
});

it('filters normalised orders by orderNumber, customer name, or phone', async () => {
  mocks.getOrders.mockResolvedValue({ data: sampleOrders });
  render(<Page />);

  await screen.findByText('Alice');

  const searchInput = screen.getByLabelText('Search Invoice #, Customer');
  fireEvent.change(searchInput, { target: { value: 'POS-102' } });
  expect(screen.getByText('Bob')).toBeInTheDocument();
  expect(screen.queryByText('Alice')).not.toBeInTheDocument();

  fireEvent.change(searchInput, { target: { value: '9998887773' } });
  expect(screen.getByText('Charlie')).toBeInTheDocument();
  expect(screen.queryByText('Bob')).not.toBeInTheDocument();
});

it('lists counter bills only and reprints one with its own shop, party and balance', async () => {
  mocks.getOrders.mockResolvedValue({ data: [{
    id: 'o9', invoiceNum: 'INV-9', franchiseId: 'f1', partyType: 'DEALER', customer: null, customerName: 'Mani Stores',
    subTotal: 500, taxAmount: 0, discountAmount: 0, totalAmount: 500, status: 'COMPLETED', paymentStatus: 'PARTIAL', createdAt: '2026-12-13T10:00:00Z',
    orderItems: [{ productId: 'p', product: { name: 'Millet Mix' }, quantity: 2, price: 250 }],
    payments: [{ paymentMode: 'CASH', paidAmount: 100, status: 'PAID' }, { paymentMode: 'CASH', paidAmount: 300, status: 'PAID', isCancelled: true }],
    invoice: { allocations: [{ amount: 150, payment: { status: 'PAID', isCancelled: false } }] },
  }] });
  render(<Page />);
  fireEvent.click(await screen.findByText('Mani Stores'));
  expect(mocks.getOrders).toHaveBeenCalledWith({ counter: true });
  expect(screen.getByText('Due ₹250')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Print' }));
  await waitFor(() => expect(mocks.print).toHaveBeenCalledTimes(1));
  expect(mocks.company).toHaveBeenCalledWith('f1');
  const html = mocks.print.mock.calls[0][0];
  for (const t of ['Branch One', 'INV-9', 'Mani Stores', 'Millet Mix', '₹500.00']) expect(html).toContain(t);
  expect(html).toMatch(/BALANCE DUE<\/span><span>₹250\.00/);
  expect(html).not.toContain('Change Returned');
});
