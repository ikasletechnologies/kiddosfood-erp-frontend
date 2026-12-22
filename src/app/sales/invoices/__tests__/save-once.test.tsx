import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// ERP-02 (duplicate invoices) and ERP-06 (failed list shown as "no invoices").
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

it('posts one invoice for a double click during the lot check, and a retry keeps the same key', async () => {
  render(<SalesInvoicesClient />);
  const card = (await screen.findAllByText('Ravi Stores'))[0].closest('article')!;
  fireEvent.click(card.querySelector('button')!); // the invoice number opens the draft
  const save = await screen.findByTitle('Save invoice; fulfilment is handled separately');

  let answerLots: (v: any) => void = () => {};
  lots = new Promise(resolve => { answerLots = resolve; });
  mocks.post.mockRejectedValueOnce(new Error('Network Error'));
  act(() => { save.click(); save.click(); });
  await act(async () => { answerLots({ data: { lots: [] } }); });
  await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('Failed to save invoice', 'error'));
  expect(mocks.post).toHaveBeenCalledTimes(1);

  mocks.post.mockResolvedValue({ data: { id: 'i1' } });
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  await waitFor(() => expect(mocks.post).toHaveBeenCalledTimes(2));
  const [first, retry] = mocks.post.mock.calls.map(c => c[1].idempotencyKey);
  expect(first).toBeTruthy();
  expect(retry).toBe(first);
});

it('says invoices are unavailable instead of showing an empty list', async () => {
  invoicesDown = true;
  mocks.drafts.mockResolvedValue({ data: [] });
  render(<SalesInvoicesClient />);
  expect(await screen.findByText(/Invoices are unavailable right now/)).toBeVisible();
  expect(screen.queryByText('No Invoices Found')).not.toBeInTheDocument();
  invoicesDown = false;
  fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
  expect(await screen.findByText('No Invoices Found')).toBeVisible();
});
