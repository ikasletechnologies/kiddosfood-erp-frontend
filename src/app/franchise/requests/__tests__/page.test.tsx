import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  user: { role: 'FRANCHISE_ADMIN', franchiseId: 'f1' } as any,
  getAllRequests: vi.fn(),
  getAllProducts: vi.fn(async () => ({ data: [] })),
  getAllFranchises: vi.fn(async () => ({ data: [] })),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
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

    const link = await screen.findByRole('link', { name: /Open Order FO-2026-0042/i });
    expect(link).toHaveAttribute('href', '/franchise-orders?search=FO-2026-0042');
    expect(screen.getByText('Approved. Order FO-2026-0042 placed with HQ.')).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: /Dispatch Goods/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Start Processing/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Confirm Receipt/i })).not.toBeInTheDocument();
  }
);
