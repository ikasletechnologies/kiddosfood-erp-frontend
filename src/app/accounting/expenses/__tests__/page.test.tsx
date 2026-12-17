import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getExpenses: vi.fn(async () => ({ data: [] })),
  recordExpense: vi.fn(async () => ({ data: { id: 'exp-1' } })),
  getAccounts: vi.fn(async () => ({
    data: [
      { id: 'acc-cash-1', name: 'Petty Cash', accountCode: 'CSH-01', type: 'CASH', status: 'ACTIVE', balance: 10000 },
      { id: 'acc-bank-1', name: 'HDFC Bank', accountCode: 'BNK-01', type: 'BANK', status: 'ACTIVE', balance: 50000 },
    ],
  })),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  accountingApi: {
    getExpenses: mocks.getExpenses,
    recordExpense: mocks.recordExpense,
  },
  accountsApi: {
    getAll: mocks.getAccounts,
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

async function openNewExpenseForm() {
  render(<Page />);
  const addButtons = await screen.findAllByRole('button', { name: /Add Expense/i });
  fireEvent.click(addButtons[0]);
  fireEvent.change(screen.getByPlaceholderText('Enter item description...'), {
    target: { value: 'Courier Charges' },
  });
  fireEvent.change(screen.getByPlaceholderText('0.00'), {
    target: { value: '250' },
  });
}

it('sends BANK_TRANSFER when Bank Transfer is selected', async () => {
  await openNewExpenseForm();

  fireEvent.change(screen.getByLabelText('Payment Type'), {
    target: { value: 'Bank Transfer' },
  });

  const saveBtn = screen.getByRole('button', { name: /Save Expense/i });
  await waitFor(() => expect(saveBtn).not.toBeDisabled());
  fireEvent.click(saveBtn);

  await waitFor(() => expect(mocks.recordExpense).toHaveBeenCalledTimes(1));
  expect(mocks.recordExpense).toHaveBeenCalledWith(
    expect.objectContaining({
      accountId: 'acc-bank-1',
      paymentMode: 'BANK_TRANSFER',
    })
  );
});

it('shows cheque inputs when Cheque is selected, requires number and date, and sends cheque fields', async () => {
  await openNewExpenseForm();

  expect(screen.queryByLabelText(/Cheque Number/i)).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Payment Type'), {
    target: { value: 'Cheque' },
  });

  const chequeNoInput = screen.getByLabelText(/Cheque Number/i);
  const chequeDateInput = screen.getByLabelText(/Cheque Date/i);
  const bankNameInput = screen.getByLabelText(/Bank Name/i);

  expect(chequeNoInput).toBeRequired();
  expect(chequeDateInput).toBeRequired();
  expect(bankNameInput).not.toBeRequired();

  const saveBtn = screen.getByRole('button', { name: /Save Expense/i });
  await waitFor(() => expect(saveBtn).not.toBeDisabled());

  // Missing cheque number
  fireEvent.click(saveBtn);
  expect(mocks.toastError).toHaveBeenCalledWith('Enter cheque number');
  expect(mocks.recordExpense).not.toHaveBeenCalled();

  // Missing cheque date
  fireEvent.change(chequeNoInput, { target: { value: 'CHQ-456' } });
  fireEvent.click(saveBtn);
  expect(mocks.toastError).toHaveBeenCalledWith('Select cheque date');
  expect(mocks.recordExpense).not.toHaveBeenCalled();

  // Valid cheque submission
  fireEvent.change(chequeDateInput, { target: { value: '2026-12-17' } });
  fireEvent.change(bankNameInput, { target: { value: 'HDFC Bank' } });
  fireEvent.click(saveBtn);

  await waitFor(() => expect(mocks.recordExpense).toHaveBeenCalledTimes(1));
  expect(mocks.recordExpense).toHaveBeenCalledWith(
    expect.objectContaining({
      paymentMode: 'CHEQUE',
      chequeNumber: 'CHQ-456',
      chequeDate: '2026-12-17',
      bankName: 'HDFC Bank',
    })
  );
});
