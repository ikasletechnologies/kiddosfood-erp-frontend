import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createReturn: vi.fn(),
  receiveReturn: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  salesApi: {
    createDeliveryChallanReturn: mocks.createReturn,
    receiveDeliveryChallanReturn: mocks.receiveReturn,
  },
}));

import { ReturnGoodsModal } from '../ReturnGoodsModal';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const challan = {
  id: 'dc-1',
  challanNo: 'DC-001',
  items: [{ id: 'dci-1', productName: 'Ghee Tin', quantity: 5, unit: 'PCS' }],
};

function renderAndSubmit() {
  const onClose = vi.fn();
  const onReturned = vi.fn();
  const showToast = vi.fn();
  render(
    <ReturnGoodsModal
      challan={challan}
      onClose={onClose}
      onReturned={onReturned}
      showToast={showToast}
    />
  );
  fireEvent.change(screen.getByLabelText('Return quantity for Ghee Tin'), {
    target: { value: '2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Record Return' }));
  return { onClose, onReturned, showToast };
}

it('shows success toast and closes when receive returns HTTP 403', async () => {
  mocks.createReturn.mockResolvedValue({
    data: { id: 'ret-1', returnNumber: 'DCR-001', items: [{ id: 'ri-1' }] },
  });
  mocks.receiveReturn.mockRejectedValue({
    response: { status: 403, data: { error: 'Forbidden' } },
  });

  const { onReturned, showToast } = renderAndSubmit();

  await waitFor(() => expect(onReturned).toHaveBeenCalledTimes(1));
  expect(showToast).toHaveBeenCalledWith(
    'Return DCR-001 sent. The sender must receive it to update stock.',
    'success'
  );
});

it('shows warning toast and closes when receive fails with non-403 error', async () => {
  mocks.createReturn.mockResolvedValue({
    data: { id: 'ret-2', returnNumber: 'DCR-002', items: [{ id: 'ri-2' }] },
  });
  mocks.receiveReturn.mockRejectedValue({
    response: { status: 500, data: { error: 'Stock locked' } },
  });

  const { onReturned, showToast } = renderAndSubmit();

  await waitFor(() => expect(onReturned).toHaveBeenCalledTimes(1));
  expect(showToast).toHaveBeenCalledWith(
    'Return DCR-002 was saved, but receiving it failed: Stock locked',
    'warning'
  );
});

it('shows red error toast and keeps modal open when create fails', async () => {
  mocks.createReturn.mockRejectedValue({
    response: { status: 400, data: { error: 'Exceeds dispatched qty' } },
  });

  const { onReturned, showToast } = renderAndSubmit();

  await waitFor(() =>
    expect(showToast).toHaveBeenCalledWith('Exceeds dispatched qty', 'error')
  );
  expect(mocks.receiveReturn).not.toHaveBeenCalled();
  expect(onReturned).not.toHaveBeenCalled();
});

it('shows recorded success toast and closes when both create and receive succeed', async () => {
  mocks.createReturn.mockResolvedValue({
    data: { id: 'ret-3', returnNumber: 'DCR-003', items: [{ id: 'ri-3' }] },
  });
  mocks.receiveReturn.mockResolvedValue({
    data: { items: [{ id: 'ri-3', recallId: null }] },
  });

  const { onReturned, showToast } = renderAndSubmit();

  await waitFor(() => expect(onReturned).toHaveBeenCalledTimes(1));
  expect(showToast).toHaveBeenCalledWith('Return DCR-003 recorded', 'success');
});
