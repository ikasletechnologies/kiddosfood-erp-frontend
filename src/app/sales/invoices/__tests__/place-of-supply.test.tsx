import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// The picked party's GSTIN state decides CGST + SGST or IGST; its city never does.
const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), toast: vi.fn(), user: { role: 'SUPER_ADMIN' }, params: new URLSearchParams(), router: { push: vi.fn(), replace: vi.fn() }, franchises: [] as any[], customers: [] as any[] }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.toast }) }));
vi.mock('next/navigation', () => ({ useRouter: () => mocks.router, useSearchParams: () => mocks.params }));
vi.mock('@/lib/api/base', () => ({ default: { get: mocks.get, post: mocks.post } }));
vi.mock('@/lib/api', () => {
  const empty = async () => ({ data: [] });
  return {
    customersApi: { getAll: async () => ({ data: mocks.customers }) }, productsFullApi: { getAll: async () => ({ data: [{ id: 'p1', name: 'Mango Pickle', sku: 'MP', customerPrice: 100, franchisePrice: 100, gstRate: 5, currentStock: 50, unit: 'PC' }] }) },
    franchiseApi: { getAll: async () => ({ data: mocks.franchises }) }, dealersApi: { getAll: empty }, salesApi: {},
    settingsApi: { getCompanyProfile: async () => ({ data: null }) },
    draftsApi: { getDrafts: empty, deleteDraft: async () => ({}), saveDraft: async () => ({ data: {} }) },
  };
});
vi.mock('@/components/documents/GSTInvoice', () => ({ default: () => null }));
vi.mock('@/components/sales/LotSelector', () => ({ default: () => null, LotLineControl: () => null }));
vi.mock('@/components/sales/InvoiceLotAllocation', () => ({ default: () => null }));
vi.mock('@/components/sales/InvoiceEWayBills', () => ({ default: () => null }));
import SalesInvoicesClient from '../SalesInvoicesClient';

beforeEach(() => {
  mocks.franchises = [{ id: 'hq', name: 'Head Office', isHQ: true }, { id: 'f1', name: 'Adyar Branch', location: 'Chennai', gstNumber: '33ABCDE1234F1Z5' }];
  mocks.customers = [{ id: 'c1', name: 'Kochi Stores', state: 'Tamil Nadu', gstNumber: '32ABCDE1234F1Z5' }, { id: 'c2', name: 'Plain Buyer' }];
  mocks.get.mockImplementation((url: string) => Promise.resolve({ data: url === '/api/settings/company' ? { state: 'Tamil Nadu' } : url.includes('lot-suggestions') ? { lots: [] } : [] }));
  mocks.post.mockResolvedValue({ data: { id: 'i1' } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const pick = async (typed: string, box: HTMLElement) => {
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: typed } });
  const options = await screen.findAllByText(new RegExp(typed));
  const option = options[options.length - 1];
  fireEvent.mouseDown(option);
  fireEvent.click(option);
};
const partyBox = () => screen.getAllByPlaceholderText(/search/i).find(e => !e.closest('table'))!;
const itemBox = () => document.querySelector('.invoice-items-table input[type="text"], .invoice-items-table input:not([type])') as HTMLElement;
const place = () => Array.from(document.querySelectorAll("select")).find(s => Array.from(s.options).some(o => o.value === 'Puducherry'))!;
/** The tax the item line shows as chosen. */
const lineTax = () => Array.from(document.querySelectorAll<HTMLSelectElement>('.invoice-items-table select')).find(s => Array.from(s.options).some(o => o.value === 'GST@5%'))!.selectedOptions[0].text;

it('a franchise in Chennai is billed CGST + SGST, not IGST', async () => {
  render(<SalesInvoicesClient initialView="create" />);
  fireEvent.click(await screen.findByRole('button', { name: /^Franchise$/ }));
  await pick('Adyar Branch', partyBox());
  await waitFor(() => expect(place().value).toBe('Tamil Nadu'));
  await pick('Mango Pickle', itemBox());
  expect(await screen.findByText('CGST')).toBeVisible();
  expect(screen.getByText('SGST')).toBeVisible();
  expect(screen.queryByText('IGST')).toBeNull();
  expect(lineTax()).toBe('GST@5%');
  fireEvent.change(place(), { target: { value: 'Kerala' } });
  expect(await screen.findByText('IGST')).toBeVisible();
  expect(screen.queryByText('CGST')).toBeNull();
  expect(lineTax()).toBe('IGST@5%');
  fireEvent.change(place(), { target: { value: 'Tamil Nadu' } });
  expect(await screen.findByText('CGST')).toBeVisible();
  expect(lineTax()).toBe('GST@5%');
});

it('uses the customer GSTIN state, and will not save without a place of supply', async () => {
  render(<SalesInvoicesClient initialView="create" />);
  await waitFor(() => expect(mocks.get).toHaveBeenCalled());
  await pick('Kochi Stores', partyBox());
  await waitFor(() => expect(place().value).toBe('Kerala'));
  await pick('Plain Buyer', partyBox());
  await waitFor(() => expect(place().value).toBe(''));
  await pick('Mango Pickle', itemBox());
  fireEvent.click(screen.getByTitle('Save invoice; fulfilment is handled separately'));
  await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.stringMatching(/Place of Supply/), 'error'));
  expect(mocks.post).not.toHaveBeenCalled();
  fireEvent.change(place(), { target: { value: 'Tamil Nadu' } });
  fireEvent.click(screen.getByTitle('Save invoice; fulfilment is handled separately'));
  await waitFor(() => expect(mocks.post).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ stateOfSupply: 'Tamil Nadu' }), ...(mocks.post.mock.calls[0]?.slice(2) ?? [])));
});
