import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// HQ picks whose invoices it sees; a branch login makes its own and can add the cash account it needs.
const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), toast: vi.fn(), user: { role: 'SUPER_ADMIN' } as any, params: new URLSearchParams(), router: { push: vi.fn(), replace: vi.fn() }, franchises: [{ id: 'h', name: 'Main', isHQ: true }, { id: 'f1', name: 'Raj' }] }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.toast }) }));
vi.mock('next/navigation', () => ({ useRouter: () => mocks.router, useSearchParams: () => mocks.params }));
vi.mock('@/lib/api/base', () => ({ default: { get: mocks.get, post: mocks.post } }));
vi.mock('@/lib/api', () => {
  const empty = async () => ({ data: [] });
  return {
    customersApi: { getAll: empty }, productsFullApi: { getAll: empty }, dealersApi: { getAll: empty }, salesApi: {},
    franchiseApi: { getAll: async () => ({ data: mocks.franchises }) },
    settingsApi: { getCompanyProfile: async () => ({ data: null }) },
    draftsApi: { getDrafts: empty, deleteDraft: async () => ({}), saveDraft: async () => ({ data: {} }) },
  };
});
vi.mock('@/components/documents/GSTInvoice', () => ({ default: () => null }));
import SalesInvoicesClient from '../SalesInvoicesClient';

const bill = (n: string, franchise: any) => ({ id: n, status: 'PAID', finalAmount: 100, createdAt: '2026-12-24T05:00:00Z', payments: [], order: { id: 'o' + n, invoiceNum: 'INV-2026-000' + n, partyType: 'CUSTOMER', customerName: 'Buyer ' + n, franchiseId: franchise.id, franchise } });
const bills = [bill('1', mocks.franchises[0]), bill('2', mocks.franchises[1])];
let accounts: any[];

beforeEach(() => {
  accounts = [{ id: 'b', type: 'BANK', status: 'ACTIVE' }];
  mocks.get.mockImplementation(async (url: string) => {
    if (url.startsWith('/api/sales/invoices?')) {
      const id = new URLSearchParams(url.split('?')[1]).get('franchiseId');
      return { data: bills.filter(b => !id || b.order.franchiseId === id) };
    }
    return { data: url === '/api/accounts' ? accounts : [] };
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('HQ sees its own invoices first, then a branch, then all with the branch name', async () => {
  mocks.user = { role: 'SUPER_ADMIN' };
  render(<SalesInvoicesClient />);
  await screen.findByText('Buyer 1');
  await waitFor(() => expect(screen.queryByText('Buyer 2')).toBeNull());
  const branch = screen.getByLabelText('Branch');
  fireEvent.change(branch, { target: { value: 'f1' } });
  await screen.findByText('Buyer 2');
  expect(screen.queryByText('Buyer 1')).toBeNull();
  fireEvent.change(branch, { target: { value: 'all' } });
  await screen.findByText('Buyer 1');
  const cards = screen.getAllByRole('article');
  expect(within(cards[0]).getByText('Head Office')).toBeVisible();
  expect(within(cards[1]).getByText('Raj')).toBeVisible();
  // Looking at a branch does not change who the next new invoice is billed from.
  fireEvent.change(branch, { target: { value: 'f1' } });
  await waitFor(() => expect(screen.queryByText('Buyer 1')).toBeNull());
  fireEvent.click(screen.getByText('New Invoice'));
  expect(screen.getByDisplayValue('Main')).toBeVisible();
});

it('a branch login sees no branch filter and can add its missing cash account', async () => {
  mocks.user = { role: 'FRANCHISE_ADMIN', franchiseId: 'f1' };
  mocks.post.mockImplementation(async () => { accounts = [...accounts, { id: 'c', type: 'CASH', status: 'ACTIVE' }]; return { data: {} }; });
  render(<SalesInvoicesClient />);
  await screen.findByText('Buyer 2');
  expect(screen.queryByLabelText('Branch')).toBeNull();
  fireEvent.click(screen.getByText('New Invoice'));
  const add = await screen.findByRole('button', { name: 'Add cash account' });
  await act(async () => { fireEvent.click(add); });
  expect(mocks.post).toHaveBeenCalledWith('/api/accounts', { name: 'Cash', type: 'CASH', balance: 0 });
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Add cash account' })).toBeNull());
});
