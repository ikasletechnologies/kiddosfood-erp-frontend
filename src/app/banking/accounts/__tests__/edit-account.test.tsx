import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getAll: vi.fn(), create: vi.fn(), update: vi.fn(), push: vi.fn(), toast: vi.fn() }));
vi.mock('@/lib/api', () => ({ accountsApi: { getAll: mocks.getAll, create: mocks.create, update: mocks.update, delete: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.toast }) }));
import AccountsPage from '../page';

const used = { id: 'a1', name: 'SBI Bank', type: 'BANK', balance: 500, status: 'ACTIVE', accountCode: 'ACC-001', hasHistory: true };
const unused = { id: 'a2', name: 'Petty', type: 'CASH', balance: 10, status: 'ACTIVE', accountCode: 'ACC-002', hasHistory: false };
beforeEach(() => { mocks.getAll.mockResolvedValue({ data: [used, unused] }); mocks.update.mockResolvedValue({}); mocks.create.mockResolvedValue({}); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('a used account can only be renamed', async () => {
  render(<AccountsPage />);
  fireEvent.click(await screen.findByLabelText('Edit SBI Bank'));
  expect(mocks.push).not.toHaveBeenCalled(); // the card itself opens the account
  expect(screen.getByLabelText('Account Type')).toBeDisabled();
  expect(screen.getByLabelText('Current Balance')).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Account Name'), { target: { value: ' SBI Current ' } });
  fireEvent.click(screen.getByText('Save Changes'));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('a1', { name: 'SBI Current' }));
  expect(mocks.create).not.toHaveBeenCalled();
});

it('an unused account can be corrected fully, and Create afterwards starts empty', async () => {
  render(<AccountsPage />);
  fireEvent.click(await screen.findByLabelText('Edit Petty'));
  fireEvent.change(screen.getByLabelText('Account Type'), { target: { value: 'UPI' } });
  fireEvent.change(screen.getByLabelText('Opening Balance'), { target: { value: '75.5' } });
  fireEvent.click(screen.getByText('Save Changes'));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('a2', { name: 'Petty', type: 'UPI', balance: 75.5 }));
  await waitFor(() => expect(screen.queryByText('Save Changes')).toBeNull());
  fireEvent.click(screen.getByText('Create Account'));
  expect(screen.getByLabelText('Account Name')).toHaveValue('');
});
