import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

// ERP-25: a failed bill load used to read as "nothing owed".
const mocks = vi.hoisted(() => ({ bills: vi.fn(), orders: [] as any[] }));
const empty = async () => ({ data: [] });
vi.mock('@/lib/api/procurement.api', () => ({ vendorInvoicesApi: { getAll: mocks.bills }, purchaseOrdersApi: { getAll: async () => ({ data: mocks.orders }) }, vendorsApi: { getAll: async () => ({ data: [] }) } }));
vi.mock('@/lib/api/accounting.api', () => ({ accountsApi: { getAll: async () => ({ data: [] }) }, accountingApi: {} }));
vi.mock('@/lib/api/base', () => ({ default: {} }));
import Page from '../page';
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('shows balances as unknown, not zero, until the bills load', async () => {
  mocks.bills.mockRejectedValue(new Error('server down'));
  render(<Page />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load: Supplier bills. Balances below are incomplete.');
  expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(4);
  mocks.bills.mockImplementation(empty);
  fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(screen.queryByText('—')).not.toBeInTheDocument();
});

it('says when the login has no permission', async () => {
  mocks.bills.mockRejectedValue({ response: { status: 403 } });
  render(<Page />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Supplier bills (no permission)');
});

it('counts a billed order once and an applied advance as paid', async () => {
  const now = new Date().toISOString();
  mocks.orders = [{ id: 'po1', poNumber: 'PO-1', totalAmount: 525, createdAt: now }];
  mocks.bills.mockResolvedValue({ data: [{ id: 'b1', poId: 'po1', invoiceNumber: 'BILL-1', amount: 525, advanceApplied: 125, paidAmount: 0, createdAt: now }] });
  render(<Page />);
  expect((await screen.findAllByText('BILL-1')).length).toBeGreaterThan(0);
  expect(screen.queryByText('PO-1')).not.toBeInTheDocument();
  expect(screen.getAllByText('₹400.00').length).toBeGreaterThan(0);
});
