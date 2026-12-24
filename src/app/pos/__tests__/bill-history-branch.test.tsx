import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: { role: 'SUPER_ADMIN' } as any, franchises: vi.fn(async () => ({ data: [{ id: 'h', name: 'Main', isHQ: true }, { id: 'f1', name: 'Raj' }] })) }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/lib/api', () => ({
  franchiseApi: { getAll: mocks.franchises }, salesApi: {}, settingsApi: {},
  posApi: { getOrders: async () => ({ data: [['1', 'h'], ['2', 'f1']].map(([n, franchiseId]) => ({ id: n, invoiceNum: 'INV-' + n, customerName: 'Buyer ' + n, franchiseId, totalAmount: 10, createdAt: '2026-12-24T05:00:00Z' })) }) },
}));
import Page from '../invoices/page';
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('HQ sees which branch made each bill and can pick one', async () => {
  mocks.user = { role: 'SUPER_ADMIN' };
  render(<Page />);
  const row = (await screen.findByText('Buyer 2')).closest('tr')!;
  expect(row).toHaveTextContent('Raj');
  expect(screen.getByText('Buyer 1').closest('tr')).toHaveTextContent('Head Office');
  fireEvent.change(screen.getByLabelText('Branch'), { target: { value: 'f1' } });
  expect(screen.queryByText('Buyer 1')).toBeNull();
  fireEvent.click(row);
  expect(screen.getByText('Billed by Raj')).toBeVisible();
});

it('a branch login sees no branch filter', async () => {
  mocks.user = { role: 'FRANCHISE_ADMIN', franchiseId: 'f1' };
  render(<Page />);
  await screen.findByText('Buyer 2');
  expect(screen.queryByLabelText('Branch')).toBeNull();
  expect(mocks.franchises).not.toHaveBeenCalled();
});
