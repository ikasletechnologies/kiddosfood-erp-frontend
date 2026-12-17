import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  getOrders: vi.fn(),
  getCustomers: vi.fn(async () => ({ data: [] })),
  getAccounts: vi.fn(),
  recordPayment: vi.fn(async (_payload: any) => ({ data: { id: 'pay-1' } })),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock('@/lib/api/base', () => ({
  default: {
    get: mocks.apiGet,
  },
}));

vi.mock('@/lib/api/sales.api', () => ({
  customersApi: { getAll: mocks.getCustomers },
  salesApi: { getSalesOrders: mocks.getOrders },
}));

vi.mock('@/lib/api/accounting.api', () => ({
  accountingApi: { recordPayment: mocks.recordPayment },
  accountsApi: { getAll: mocks.getAccounts },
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

const invoiceRow = {
  id: 'inv-1',
  invoiceNumber: 'INV-100',
  orderId: 'ord-1',
  finalAmount: 1000,
  paidAmount: 200,
  order: {
    id: 'ord-1',
    partyType: 'DEALER',
    partyId: 'dlr-9',
    customerId: null,
    customerName: 'Metro Dealers',
  },
};

const salesOrderRow = {
  id: 'so-1',
  orderNumber: 'SO-999',
  customerId: 'cust-2',
  customerName: 'Order Only Party',
  grandTotal: 500,
  paidAmount: 0,
};

it('shows Collect only on invoice rows and sends exact Record Payment payload without createdBy', async () => {
  mocks.apiGet.mockResolvedValue({ data: [invoiceRow] });
  mocks.getOrders.mockResolvedValue({ data: [salesOrderRow] });
  mocks.getAccounts.mockResolvedValue({
    data: [
      { id: 'acc-cash-1', name: 'Main Cash', accountCode: 'CSH-1', type: 'CASH', status: 'ACTIVE', balance: 5000 },
      { id: 'acc-bank-1', name: 'HDFC Bank', accountCode: 'BNK-1', type: 'BANK', status: 'ACTIVE', balance: 20000 },
    ],
  });

  render(<Page />);

  // Each row is drawn twice: in the table and as a card for phones.
  expect((await screen.findAllByText('INV-100')).length).toBeGreaterThan(0);
  expect(screen.getAllByText('SO-999').length).toBeGreaterThan(0);

  // Only the invoice row should have a Collect button, not the sales order row
  const collectButtons = screen.getAllByRole('button', { name: 'Collect' });
  expect(collectButtons).toHaveLength(1);

  fireEvent.click(collectButtons[0]);
  fireEvent.click(screen.getByRole('button', { name: 'BANK' }));

  expect(await screen.findByText('HDFC Bank')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Confirm Payment' }));

  await waitFor(() => expect(mocks.recordPayment).toHaveBeenCalledTimes(1));
  const payload = mocks.recordPayment.mock.calls[0][0];
  expect(payload).toEqual(
    expect.objectContaining({
      amount: 800,
      flow: 'IN',
      status: 'PAID',
      method: 'BANK_TRANSFER',
      sourceAccount: 'acc-bank-1',
      entityId: 'dlr-9',
      entityType: 'DEALER',
      entity: 'Metro Dealers',
      allocations: [{ invoiceId: 'inv-1', amount: 800 }],
      linkedDocType: 'INVOICE',
      linkedDocId: 'ord-1',
      type: 'INVOICE_LINKED',
      sourceModule: 'MANUAL',
    })
  );
  expect(payload).not.toHaveProperty('createdBy');
});

it('blocks saving with a toast when there is no compatible account for the selected mode', async () => {
  mocks.apiGet.mockResolvedValue({ data: [invoiceRow] });
  mocks.getOrders.mockResolvedValue({ data: [] });
  mocks.getAccounts.mockResolvedValue({
    data: [
      { id: 'acc-cash-1', name: 'Main Cash', accountCode: 'CSH-1', type: 'CASH', status: 'ACTIVE', balance: 5000 },
    ],
  });

  render(<Page />);

  fireEvent.click(await screen.findByRole('button', { name: 'Collect' }));
  fireEvent.click(screen.getByRole('button', { name: 'UPI' }));

  expect(screen.getByText(/No active UPI account found/i)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Confirm Payment' }));

  expect(mocks.toastError).toHaveBeenCalledWith('No active UPI account available for UPI');
  expect(mocks.recordPayment).not.toHaveBeenCalled();
});
