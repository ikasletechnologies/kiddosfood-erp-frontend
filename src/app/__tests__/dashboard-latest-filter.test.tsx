import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

// ERP-18: a slow answer for the previous period replaced the current one.
const mocks = vi.hoisted(() => ({ summary: vi.fn(), user: { role: 'SUPER_ADMIN' } }));
vi.mock('@/lib/api', () => ({ dashboardApi: { getSummary: mocks.summary }, franchiseApi: { getAll: async () => ({ data: [] }) } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }));
import Page from '../page';
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('ignores an earlier period that answers late', async () => {
  const pending: { period: string; resolve: (v: any) => void; reject: (e: Error) => void }[] = [];
  mocks.summary.mockImplementation((p: any) => new Promise((resolve, reject) => pending.push({ period: p.period, resolve, reject })));
  render(<Page />);
  await waitFor(() => expect(pending).toHaveLength(1));
  await act(async () => { pending[0].resolve({ data: { stats: { netProfit: 111 } } }); });

  const pick = async (name: RegExp, count: number) => {
    fireEvent.click(await screen.findByRole('button', { name }));
    await waitFor(() => expect(pending).toHaveLength(count));
  };
  await pick(/week/i, 2);
  // The week request is still running when the user moves on.
  await pick(/month/i, 3);
  await act(async () => { pending[2].resolve({ data: { stats: { netProfit: 333 } } }); });
  await act(async () => { pending[1].reject(new Error('slow week failed')); });
  expect(screen.queryByText(/Failed to load dashboard/)).not.toBeInTheDocument();
  expect(document.body.textContent).toContain('333');
});
