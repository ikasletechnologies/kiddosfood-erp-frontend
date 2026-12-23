import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  user: { role: 'FRANCHISE_ADMIN', franchiseId: 'f1' } as any,
  params: new URLSearchParams(),
  getAllRequests: vi.fn(),
  approve: vi.fn(async () => ({ data: {} })),
  reject: vi.fn(async () => ({ data: {} })),
  getAllProducts: vi.fn(async (): Promise<any> => ({ data: [] })),
  getAllFranchises: vi.fn(async () => ({ data: [] })),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => mocks.params,
}));

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: any) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user, loading: false }),
}));

vi.mock('@/lib/api', () => ({
  franchiseProductRequestsApi: {
    getAll: mocks.getAllRequests,
    approve: mocks.approve,
    reject: mocks.reject,
  },
  franchiseApi: {
    getAll: mocks.getAllFranchises,
  },
  productsFullApi: {
    getAll: mocks.getAllProducts,
  },
}));

vi.mock('react-hot-toast', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

import Page from '../page';

const approvedRequest = {
  id: 'req-1',
  requestNumber: 'FPR-2026-0001',
  status: 'APPROVED',
  franchiseId: 'f1',
  franchise: { id: 'f1', name: 'Coimbatore Branch' },
  orderId: 'ord-1',
  orderNumber: 'FO-2026-0042',
  createdAt: '2026-12-10T10:00:00Z',
  products: [
    {
      productId: 'p1',
      productName: 'Appam Batter',
      unit: 'KG',
      requestedQuantity: 10,
      approvedQuantity: 10,
    },
  ],
};

beforeEach(() => {
  mocks.params = new URLSearchParams();
  mocks.getAllRequests.mockResolvedValue({ data: [approvedRequest] });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it.each(['SUPER_ADMIN', 'FRANCHISE_ADMIN'])(
  'shows Open Order link and no Dispatch/Processing buttons for an approved request (%s)',
  async (role) => {
    mocks.user = { role, franchiseId: role === 'FRANCHISE_ADMIN' ? 'f1' : undefined };
    render(<Page />);
    fireEvent.click(await screen.findByRole('tab', { name: /Approved/ }));

    const link = await screen.findByRole('link', { name: /Open Order FO-2026-0042/i });
    expect(link).toHaveAttribute('href', '/franchise-orders?search=FO-2026-0042');
    expect(screen.getByText('Approved. Order FO-2026-0042 placed with HQ.')).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: /Dispatch Goods/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Start Processing/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Confirm Receipt/i })).not.toBeInTheDocument();
  }
);

const pendingRequest = {
  ...approvedRequest, status: 'PENDING', orderId: null, orderNumber: null,
  products: [
    { productId: 'p1', productName: 'Ragi Mix', unit: 'PC', requestedQuantity: 5 },
    { productId: 'p2', productName: 'Kambu', unit: 'PC', requestedQuantity: 10 },
  ],
};

async function openReview() {
  mocks.user = { role: 'SUPER_ADMIN' };
  mocks.getAllRequests.mockResolvedValue({ data: [pendingRequest] });
  mocks.getAllProducts.mockResolvedValue({ data: [{ id: 'p1', currentStock: 28 }, { id: 'p2', currentStock: 0 }] });
  render(<Page />);
  fireEvent.click(await screen.findByRole('button', { name: /Review & Approve/ }));
}

it('rejects one product and approves the rest', async () => {
  await openReview();
  expect(screen.getByText('HQ stock: 28')).toBeInTheDocument();
  expect(screen.getByText('HQ stock: 0')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reject Kambu' }));
  expect(screen.getByLabelText('Reason for rejecting Kambu')).toHaveValue('Not enough stock at HQ');
  fireEvent.click(screen.getByRole('button', { name: 'Confirm Approval' }));
  await waitFor(() => expect(mocks.approve).toHaveBeenCalledTimes(1));
  const [id, body] = mocks.approve.mock.calls[0] as any;
  expect(id).toBe('req-1');
  expect(body.items).toEqual([
    { productId: 'p1', approvedQuantity: 5, itemStatus: 'APPROVED', adminNote: undefined },
    { productId: 'p2', approvedQuantity: 0, itemStatus: 'REJECTED', adminNote: 'Not enough stock at HQ' },
  ]);
});

it('undo brings a rejected product back at the requested quantity', async () => {
  await openReview();
  fireEvent.click(screen.getByRole('button', { name: 'Reject Kambu' }));
  fireEvent.click(screen.getByRole('button', { name: 'Undo reject Kambu' }));
  expect(screen.getByLabelText('Approve quantity of Kambu')).toHaveValue(10);
});

it('rejecting every product asks for the reason and rejects the whole request', async () => {
  await openReview();
  fireEvent.click(screen.getByRole('button', { name: 'Reject Ragi Mix' }));
  fireEvent.click(screen.getByRole('button', { name: 'Reject Kambu' }));
  fireEvent.click(screen.getByRole('button', { name: 'Reject Whole Request' }));
  expect(mocks.approve).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm Rejection' }));
  await waitFor(() => expect(mocks.reject).toHaveBeenCalledWith('req-1', { rejectionReason: 'Kambu: Not enough stock at HQ' }));
});

it('shows the branch which product was rejected and why', async () => {
  mocks.user = { role: 'FRANCHISE_ADMIN', franchiseId: 'f1' };
  mocks.getAllRequests.mockResolvedValue({ data: [{ ...approvedRequest, products: [...approvedRequest.products, { productId: 'p2', productName: 'Kambu', unit: 'PC', requestedQuantity: 10, approvedQuantity: 0, itemStatus: 'REJECTED', adminNote: 'Not enough stock at HQ' }] }] });
  render(<Page />);
  fireEvent.click(await screen.findByRole('tab', { name: /Approved/ }));
  expect(await screen.findByText('Not enough stock at HQ')).toBeInTheDocument();
  expect(screen.getByText('Kambu').closest('tr')).toHaveTextContent('rejected');
});

it.each(['SUPER_ADMIN', 'FRANCHISE_ADMIN'])('opens on Pending, with the count on every tab (%s)', async (role) => {
  mocks.user = { role, franchiseId: 'f1' };
  mocks.getAllRequests.mockResolvedValue({ data: [approvedRequest, { ...pendingRequest, id: 'req-2', requestNumber: 'FPR-2026-0002' }] });
  render(<Page />);
  expect(await screen.findByText('FPR-2026-0002')).toBeInTheDocument();
  expect(screen.queryByText('FPR-2026-0001')).not.toBeInTheDocument();
  expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Pending1');
  fireEvent.click(screen.getByRole('tab', { name: /All/ }));
  expect(screen.getByText('FPR-2026-0001')).toBeInTheDocument();
});

it('a link to a handled request opens the tab it is in', async () => {
  mocks.params = new URLSearchParams('id=req-1');
  mocks.getAllRequests.mockResolvedValue({ data: [approvedRequest, { ...pendingRequest, id: 'req-2', requestNumber: 'FPR-2026-0002' }] });
  render(<Page />);
  expect(await screen.findByText('FPR-2026-0001')).toBeInTheDocument();
  expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Approved1');
});

it('says so when nothing is pending and offers all requests', async () => {
  render(<Page />);
  expect(await screen.findByText('No pending requests')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'View all requests' }));
  expect(screen.getByText('FPR-2026-0001')).toBeInTheDocument();
});
