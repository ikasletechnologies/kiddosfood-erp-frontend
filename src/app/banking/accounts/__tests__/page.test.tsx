import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), getAll: vi.fn(), update: vi.fn(), error: vi.fn(), success: vi.fn() }));
vi.mock('@/lib/api', () => ({ default: { get: mocks.get, post: mocks.post }, accountsApi: { getAll: mocks.getAll, update: mocks.update } }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { error: mocks.error, success: mocks.success }) }));
import HqPage from '../page';
import BranchPage from '../../../franchise/bank-accounts/page';

const cash = { id: 'c', name: 'Cash', type: 'CASH', balance: 0, operation: 'CASH', hasHistory: false };
const online = { id: 'o', name: 'Online (Razorpay)', type: 'BANK', balance: 900, operation: 'ONLINE', hasHistory: true };
const stuck = { id: 'p1', purpose: 'INVOICE', status: 'PAID', mode: 'test', amount: 500, description: 'Invoice 7', problem: 'Invoice is cancelled', createdAt: '2026-12-24T10:00:00Z' };
let payments: any[];
beforeEach(() => {
  payments = [];
  mocks.getAll.mockResolvedValue({ data: [online, cash] });
  mocks.update.mockResolvedValue({});
  mocks.get.mockImplementation(async (url: string) => url.endsWith('/config') ? { data: { enabled: true, mode: 'test', webhook: false } }
    : { data: { items: payments, total: payments.length, pageSize: 25, problems: payments.length } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });

it('HQ sees only Cash and Online, with no way to add an account', async () => {
  render(<HqPage />);
  expect(await screen.findByRole('region', { name: 'Cash' })).toBeVisible();
  expect(await screen.findByText(/TEST mode/)).toBeVisible();
  expect(screen.getByText(/webhook is not set/)).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Old accounts' })).toBeNull();
  expect(screen.queryByRole('button', { name: /add|create|delete/i })).toBeNull();
});

it('opening cash is saved while Cash is unused, and hidden once it is used', async () => {
  const first = render(<HqPage />);
  fireEvent.change(await screen.findByLabelText(/Opening cash/), { target: { value: '750.5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('c', { balance: 750.5 }));
  first.unmount();
  mocks.getAll.mockResolvedValue({ data: [{ ...cash, hasHistory: true }, online] });
  render(<HqPage />);
  await screen.findByRole('region', { name: 'Cash' });
  expect(screen.queryByLabelText(/Opening cash/)).toBeNull();
});

it('accounts not closed yet stay visible, apart from the two in use', async () => {
  mocks.getAll.mockResolvedValue({ data: [cash, online, { id: 'x', name: 'SBI', type: 'BANK', balance: 70, operation: null }] });
  render(<HqPage />);
  expect(within(await screen.findByRole('region', { name: 'Old accounts' })).getByText('SBI')).toBeVisible();
});

it('a payment that was taken but not saved can be retried or refunded by HQ', async () => {
  payments = [stuck];
  vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  mocks.post.mockResolvedValueOnce({ data: stuck }).mockResolvedValue({ data: { ...stuck, status: 'REFUNDED' } });
  render(<HqPage />);
  expect(await screen.findByText('Invoice is cancelled')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining('could not be saved'), expect.anything()));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Refund' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Refund' })); // not confirmed
  expect(mocks.post).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Refund' }));
  await waitFor(() => expect(mocks.post).toHaveBeenLastCalledWith('/api/online-payments/p1/refund'));
});

it('a branch cannot refund', async () => {
  mocks.getAll.mockResolvedValue({ data: [cash] });
  payments = [stuck];
  render(<BranchPage />);
  expect(await screen.findByText('Invoice is cancelled')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Refund' })).toBeNull();
});
