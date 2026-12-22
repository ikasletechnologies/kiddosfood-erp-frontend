import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// Cash received while saving a new sale invoice.
const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), drafts: vi.fn(), toast: vi.fn(), user: { role: 'SUPER_ADMIN' }, params: new URLSearchParams(), router: { push: vi.fn(), replace: vi.fn() } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.toast }) }));
vi.mock('next/navigation', () => ({ useRouter: () => mocks.router, useSearchParams: () => mocks.params }));
vi.mock('@/lib/api/base', () => ({ default: { get: mocks.get, post: mocks.post } }));
vi.mock('@/lib/api', () => {
  const empty = async () => ({ data: [] });
  return {
    customersApi: { getAll: empty }, productsFullApi: { getAll: empty }, franchiseApi: { getAll: empty }, dealersApi: { getAll: empty }, salesApi: {},
    settingsApi: { getCompanyProfile: async () => ({ data: null }) },
    draftsApi: { getDrafts: mocks.drafts, deleteDraft: async () => ({}), saveDraft: async () => ({ data: {} }) },
  };
});
vi.mock('@/components/documents/GSTInvoice', () => ({ default: () => null }));
vi.mock('@/components/sales/LotSelector', () => ({ default: () => null, LotLineControl: () => null }));
vi.mock('@/components/sales/InvoiceLotAllocation', () => ({ default: () => null }));
vi.mock('@/components/sales/InvoiceEWayBills', () => ({ default: () => null }));
import SalesInvoicesClient from '../SalesInvoicesClient';

const draft = {
  id: 'd1', updatedAt: '2026-12-01T00:00:00Z',
  data: {
    partyType: 'CUSTOMER', selectedCustomer: { id: 'c1', name: 'Ravi Stores' }, customerSearch: 'Ravi Stores', stateOfSupply: 'Tamil Nadu',
    items: [{ id: 'l1', productId: 'p1', itemSearch: 'Mango Pickle', qty: 2, unit: 'PC', rate: 100, basePrice: 100, discountPct: 0, taxPct: 5, taxLabel: 'GST@5%', batchNumber: '', batches: [], lotId: null, lotNumber: null }],
  },
};
let invoicesDown = false;
let lots: Promise<any> = Promise.resolve({ data: { lots: [] } });

beforeEach(() => {
  invoicesDown = false;
  lots = Promise.resolve({ data: { lots: [] } });
  mocks.drafts.mockResolvedValue({ data: [draft] });
  mocks.get.mockImplementation((url: string) => {
    if (url.includes('lot-suggestions')) return lots;
    if (url.startsWith('/api/sales/invoices?') && invoicesDown) return Promise.reject(new Error('server down'));
    return Promise.resolve({ data: [] });
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });


const openDraft = async () => {
  mocks.post.mockResolvedValue({ data: { id: 'i1' } });
  render(<SalesInvoicesClient />);
  const card = (await screen.findAllByText('Ravi Stores'))[0].closest('article')!;
  fireEvent.click(card.querySelector('button')!);
  return screen.findByTitle('Save invoice; fulfilment is handled separately');
};
const save = async (button: HTMLElement) => {
  await act(async () => { fireEvent.click(button); });
  await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(1));
  return mocks.post.mock.calls[0][1];
};

it('sends the full total as received cash by default', async () => {
  const button = await openDraft();
  expect(screen.getByLabelText('Received Amount (Cash)')).toHaveValue(210);
  expect(screen.getByTestId('invoice-balance')).toHaveTextContent('₹0.00');
  expect(await save(button)).toMatchObject({ paymentType: 'CASH', paymentMode: 'CASH', receivedAmount: 210 });
});

it('sends a part payment and shows the balance', async () => {
  const button = await openDraft();
  fireEvent.change(screen.getByLabelText('Received Amount (Cash)'), { target: { value: '150' } });
  expect(screen.getByTestId('invoice-balance')).toHaveTextContent('₹60.00');
  expect(await save(button)).toMatchObject({ receivedAmount: 150 });
});

it('does not save more than the total', async () => {
  const button = await openDraft();
  fireEvent.change(screen.getByLabelText('Received Amount (Cash)'), { target: { value: '211' } });
  await act(async () => { fireEvent.click(button); });
  expect(mocks.toast).toHaveBeenCalledWith(expect.stringContaining('Received amount must be'), 'error');
  expect(mocks.post).not.toHaveBeenCalled();
});

it('hides the field for credit and records no payment', async () => {
  const button = await openDraft();
  fireEvent.change(screen.getByDisplayValue('Cash'), { target: { value: 'CREDIT' } });
  expect(screen.queryByLabelText('Received Amount (Cash)')).not.toBeInTheDocument();
  expect(screen.getByTestId('invoice-balance')).toHaveTextContent('₹210.00');
  expect(await save(button)).not.toHaveProperty('receivedAmount');
});
