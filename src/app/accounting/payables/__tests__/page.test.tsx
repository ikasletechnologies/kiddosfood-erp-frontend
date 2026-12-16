import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

// ERP-25: a failed bill load used to read as "nothing owed".
const mocks = vi.hoisted(() => ({ bills: vi.fn() }));
const empty = async () => ({ data: [] });
vi.mock('@/lib/api/procurement.api', () => ({ vendorInvoicesApi: { getAll: mocks.bills }, purchaseOrdersApi: { getAll: async () => ({ data: [] }) }, vendorsApi: { getAll: async () => ({ data: [] }) } }));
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
