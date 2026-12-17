import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

// ERP-25: a failed bill load used to read as "nothing owed".
const mocks = vi.hoisted(() => ({ bills: vi.fn(), orders: [] as any[], pay: vi.fn(async (..._args: any[]) => ({ data: {} })) }));
const empty = async () => ({ data: [] });
vi.mock('@/lib/api/procurement.api', () => ({ vendorInvoicesApi: { getAll: mocks.bills }, purchaseOrdersApi: { getAll: async () => ({ data: mocks.orders }) }, vendorsApi: { getAll: async () => ({ data: [] }), recordPayment: mocks.pay } }));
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

// PUR-14: the bill's id went out as the order's id too, so a branch got "Record not found".
it('pays a bill by its own id, once per opened form, and shows what the server says is due', async () => {
  const now = new Date().toISOString();
  mocks.orders = [];
  mocks.bills.mockResolvedValue({ data: [{ id: 'b1', poId: 'po1', vendorId: 'v1', invoiceNumber: 'BILL-9', amount: 1050, returnedAmount: 105, outstanding: 945, paidAmount: 0, createdAt: now }] });
  render(<Page />);
  fireEvent.click((await screen.findAllByRole('button', { name: /Pay/ })).find(b => !/Payable/.test(b.textContent || ''))!);
  expect(screen.getAllByText('₹945.00').length).toBeGreaterThan(0);
  fireEvent.submit(document.querySelector('form')!);
  await waitFor(() => expect(mocks.pay).toHaveBeenCalledTimes(1));
  const [vendorId, body] = mocks.pay.mock.calls[0];
  expect([vendorId, body.vendorInvoiceId, body.amount]).toEqual(['v1', 'b1', 945]);
  expect(body.referenceId).toBeUndefined();
  expect(body.idempotencyKey).toMatch(/^payable-b1-/);
});
