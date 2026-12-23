import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// The Invoice Date on the form is the date sent to the server.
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
import { purchaseBusinessDate } from '@/lib/purchase-dates';
import { formatDate } from '@/lib/utils';

const draft = {
  id: 'd1', updatedAt: '2026-12-01T00:00:00Z',
  data: {
    partyType: 'CUSTOMER', selectedCustomer: { id: 'c1', name: 'Ravi Stores' }, customerSearch: 'Ravi Stores', stateOfSupply: 'Tamil Nadu',
    items: [{ id: 'l1', productId: 'p1', itemSearch: 'Mango Pickle', qty: 2, unit: 'PC', rate: 100, basePrice: 100, discountPct: 0, taxPct: 5, taxLabel: 'GST@5%', batchNumber: '', batches: [], lotId: null, lotNumber: null }],
  },
};
const day = (back: number) => purchaseBusinessDate(new Date(Date.now() - back * 86_400_000));
const shown = (iso: string) => formatDate(`${iso}T00:00:00`);
let invoicesDown = false;
let lots: Promise<any> = Promise.resolve({ data: { lots: [] } });

beforeEach(() => {
  invoicesDown = false;
  mocks.user.role = 'SUPER_ADMIN';
  delete (draft.data as any).invoiceDate;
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

const dateButton = (iso: string) => screen.getByRole('button', { name: shown(iso) });

it('starts at today and leaves the date to the server', async () => {
  const button = await openDraft();
  expect(dateButton(day(0))).toBeEnabled();
  expect((await save(button)).invoiceDate).toBeUndefined();
});

it('sends the past date shown on the form', async () => {
  (draft.data as any).invoiceDate = day(3);
  const button = await openDraft();
  expect(dateButton(day(3))).toBeInTheDocument();
  expect((await save(button)).invoiceDate).toBe(day(3));
});

it('offers no future day', async () => {
  await openDraft();
  fireEvent.click(dateButton(day(0)));
  const grid = screen.getByText('Today').closest('.w-64')!;
  const next = grid.querySelectorAll('button')[1];
  fireEvent.click(next);
  const days = Array.from(grid.querySelectorAll('button')).filter(b => /^\d+$/.test(b.textContent || ''));
  expect(days.length).toBeGreaterThan(27);
  days.forEach(b => expect(b).toBeDisabled());
});

it('locks a branch to today', async () => {
  mocks.user.role = 'FRANCHISE_ADMIN';
  (draft.data as any).invoiceDate = day(3);
  const button = await openDraft();
  expect(dateButton(day(0))).toBeDisabled();
  expect((await save(button)).invoiceDate).toBeUndefined();
});
