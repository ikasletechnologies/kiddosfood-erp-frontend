import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  user: { role: 'SUPER_ADMIN', franchiseId: undefined as string | undefined },
  getReturns: vi.fn(),
  receiveReturn: vi.fn(async () => ({ data: { id: 'ret-1' } })),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock('@/lib/api', () => ({
  salesApi: {
    getDeliveryChallanReturns: mocks.getReturns,
    receiveDeliveryChallanReturn: mocks.receiveReturn,
  },
}));

import { PendingReturns } from '../PendingReturns';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const pendingReturnFromHq = {
  id: 'ret-1',
  returnNumber: 'DCR-001',
  status: 'PENDING',
  challan: { challanNumber: 'DC-001', sourceFranchiseId: 'hq', franchiseId: 'f1' },
  items: [
    { id: 'ri-1', productName: 'Ghee Tin', quantity: 2 },
    { id: 'ri-2', productName: 'Paneer', quantity: 1 },
  ],
};

it('sends selected conditions when Receive is clicked and reloads lists', async () => {
  mocks.user = { role: 'SUPER_ADMIN', franchiseId: undefined };
  mocks.getReturns.mockResolvedValue({ data: [pendingReturnFromHq] });
  const onReceived = vi.fn();
  const showToast = vi.fn();

  render(<PendingReturns onReceived={onReceived} showToast={showToast} />);

  expect(await screen.findByText('DCR-001')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Condition for Ghee Tin'), {
    target: { value: 'DAMAGED' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Receive' }));

  await waitFor(() => expect(mocks.receiveReturn).toHaveBeenCalledTimes(1));
  expect(mocks.receiveReturn).toHaveBeenCalledWith('ret-1', [
    { returnItemId: 'ri-1', condition: 'DAMAGED' },
    { returnItemId: 'ri-2', condition: 'GOOD' },
  ]);
  expect(showToast).toHaveBeenCalledWith('Return DCR-001 received', 'success');
  expect(onReceived).toHaveBeenCalledTimes(1);
  expect(mocks.getReturns).toHaveBeenCalledTimes(2);
});

it('shows waiting text and no Receive button for a receiving franchise user', async () => {
  mocks.user = { role: 'FRANCHISE_ADMIN', franchiseId: 'f1' };
  mocks.getReturns.mockResolvedValue({ data: [pendingReturnFromHq] });
  const showToast = vi.fn();

  render(<PendingReturns showToast={showToast} />);

  expect(await screen.findByText('DCR-001')).toBeInTheDocument();
  expect(screen.getByText('Waiting for the sender to receive it')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Receive' })).not.toBeInTheDocument();
});

it('lets a branch receive a return on a challan it sent itself', async () => {
  mocks.user = { role: 'FRANCHISE_ADMIN', franchiseId: 'f1' };
  mocks.getReturns.mockResolvedValue({ data: [{ ...pendingReturnFromHq, challan: { challanNumber: 'DC-002', sourceFranchiseId: 'f1', franchiseId: null } }] });

  render(<PendingReturns showToast={vi.fn()} />);

  expect(await screen.findByRole('button', { name: 'Receive' })).toBeInTheDocument();
});
