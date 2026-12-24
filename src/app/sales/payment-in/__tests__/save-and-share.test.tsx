import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// ERP-10: Share only said "coming soon" and Print did nothing.
const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), toast: vi.fn(), receipt: vi.fn(), params: new URLSearchParams('invoiceId=i1&partyType=CUSTOMER&partyId=c1') }));
vi.mock('@/context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.toast }) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'SUPER_ADMIN' } }) }));
vi.mock('next/navigation', () => ({ useSearchParams: () => mocks.params, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/api/base', () => ({ default: { get: mocks.get, post: mocks.post } }));
vi.mock('@/lib/api', () => {
  const empty = async () => ({ data: [] });
  return {
    default: { get: async () => ({ data: { enabled: true, mode: 'test', webhook: true } }), post: mocks.post },
    customersApi: { getAll: async () => ({ data: [{ id: 'c1', name: 'Ravi Stores' }] }) }, dealersApi: { getAll: empty }, franchiseApi: { getAll: empty },
    draftsApi: { getDrafts: empty }, settingsApi: { getCompanyProfile: async () => ({ data: null }) },
  };
});
vi.mock('@/components/documents/PaymentReceipt', () => ({ default: (p: any) => { mocks.receipt(p); return <div>receipt open</div>; } }));
import Page from '../page';

beforeEach(() => {
  mocks.get.mockImplementation(async (url: string) => {
    if (url.includes('outstanding')) return { data: [{ id: 'i1', orderId: 'o1', invoiceNum: 'INV-7', finalAmount: 500, paidSoFar: 0, outstanding: 500 }] };
    return { data: [] };
  });
  mocks.post.mockResolvedValue({ data: { id: 'pay1', paymentNumber: '12', paidAmount: 500, paymentMode: 'CASH', status: 'PAID', createdAt: '2026-12-16T10:00:00Z' } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const choose = async (name: RegExp) => {
  render(<Page />);
  await screen.findByText(/INV-7/);
  await waitFor(() => expect(screen.getByText('Amount to be Received')).toBeVisible());
  fireEvent.click(screen.getByRole('button', { name: 'Share' }));
  fireEvent.click(screen.getByRole('button', { name }));
  await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1));
};

it('Save & Share saves once, then opens the receipt of that payment', async () => {
  await choose(/Save & Share receipt/);
  expect(await screen.findByText('receipt open')).toBeVisible();
  const { receipt, autoPrint } = mocks.receipt.mock.calls[0][0];
  expect(autoPrint).toBe(false);
  expect(receipt).toMatchObject({ partyName: 'Ravi Stores', amount: 500, invoiceNums: ['INV-7'], accountName: 'Cash' });
});

it('Save & New stays on a cleared form, in Cash', async () => {
  await choose(/Save & New/);
  await waitFor(() => expect(screen.queryByText('Amount to be Received')).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Save Draft' })).toBeVisible();
  expect(mocks.receipt).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Cash' })).toHaveAttribute('aria-pressed', 'true');
});

it('Online offers no Save: a payment link is made for the one invoice', async () => {
  render(<Page />);
  await screen.findByText(/INV-7/);
  await waitFor(() => expect(screen.getByText('Amount to be Received')).toBeVisible());
  fireEvent.click(screen.getByRole('button', { name: 'Online' }));
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
  mocks.post.mockResolvedValue({ data: { id: 'op1', status: 'CREATED', amount: 500, description: 'Invoice INV-7', paymentLinkUrl: 'https://rzp.io/x' } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Payment link' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Payment link' }));
  expect(await screen.findByText('https://rzp.io/x')).toBeVisible();
  expect(mocks.post).toHaveBeenCalledWith('/api/online-payments', { purpose: 'INVOICE', invoiceId: 'i1', amount: 500, asLink: true });
  expect(mocks.post).toHaveBeenCalledTimes(1);
});
