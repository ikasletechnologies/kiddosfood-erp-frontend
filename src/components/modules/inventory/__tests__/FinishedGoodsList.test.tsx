import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const products = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, name: `MIX ${String(i).padStart(2, '0')}`, sku: `FG-MIX${i}-500G`, category: 'HEALTH MIX', unit: 'PC' }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../ProductDemandDrawer', () => ({ default: ({ item }: any) => (item ? <p>Orders for {item.productName}</p> : null) }));
vi.mock('../BranchStockDrawer', () => ({ default: () => null }));
vi.mock('../FinishedGoodsLotsPanel', () => ({ default: ({ sku }: any) => <p>Lots of {sku}</p> }));
vi.mock('../FinishedGoodsLowStockSettings', async () => ({
  useFinishedGoodsLowStock: () => ({ threshold: 5 }), FinishedGoodsLowStockNotice: () => null, FinishedGoodsStockBadge: () => null,
}));
vi.mock('@/lib/api', () => ({
  productsFullApi: { getAll: async () => ({ data: products }) },
  franchiseProductRequestsApi: { getAll: async () => ({ data: [{ id: 'r1', status: 'PENDING', franchiseId: 'b', products: [{ productId: 'p7', requestedQuantity: 8 }] }] }) },
  franchiseOrdersApi: { getAll: async () => ({ data: [] }) }, franchiseApi: { getAll: async () => ({ data: [] }) },
  // Only MIX 29 has plenty and MIX 28 a little; the rest are empty.
  rawMaterialsApi: { getAll: async () => ({ data: products.map((p, i) => ({ ...p, id: `i${i}`, category: 'FINISHED_GOOD', currentStock: i === 29 ? 90 : i === 28 ? 4 : 0, franchiseId: null })) }) },
  recallApi: { quarantineSummary: async () => ({ data: [] }) },
  lotPricingApi: { listProducts: async () => ({ data: { showCost: false, products: [{ sku: 'FG-MIX29-500G', customerPrice: 360, dealerPrice: null, franchisePrice: 28, upcountryFranchisePrice: 36 }] } }) },
}));
import FinishedGoodsStockClient from '../FinishedGoodsStockClient';
afterEach(cleanup);

const names = () => screen.getAllByText(/^MIX \d\d$/).map((n) => n.textContent);
const card = (name: string) => screen.getByRole('button', { name });

it('lists products with stock first, 25 to a page, and names each price', async () => {
  render(<FinishedGoodsStockClient />);
  await screen.findByText('MIX 29');
  expect(names().slice(0, 3)).toEqual(['MIX 29', 'MIX 28', 'MIX 00']);
  expect(names()).toHaveLength(25);
  const row = screen.getByText('MIX 29').closest('tr')!;
  expect(within(row).getByText('Customer').parentElement!.textContent).toBe('Customer₹360.00');
  expect(within(row).getByText('Dealer').parentElement!.textContent).toBe('DealerNot set');
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(names()).toHaveLength(5);
  // Filtering from page 2 starts again at the first page.
  fireEvent.click(card('Low Stock'));
  expect(names()).toEqual(['MIX 28']);
});

it('each card shows the number of products it filters to', async () => {
  render(<FinishedGoodsStockClient />);
  await screen.findByText('MIX 29');
  expect(card('In Stock')).toHaveAccessibleDescription(/^1/);
  expect(card('Low Stock')).toHaveAccessibleDescription(/^1/);
  expect(card('Out of Stock')).toHaveAccessibleDescription(/^28/);
  fireEvent.click(card('In Stock'));
  expect(names()).toEqual(['MIX 29']);
});

it('branch orders waiting for approval can be filtered and opened; an empty search can be reset', async () => {
  render(<FinishedGoodsStockClient />);
  await screen.findByText('MIX 29');
  fireEvent.click(screen.getByRole('button', { name: /Waiting for approval: 8 PC/ }));
  expect(names()).toEqual(['MIX 07']);
  fireEvent.click(screen.getByRole('button', { name: '8 PC waiting' }));
  expect(screen.getByText('Orders for MIX 07')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Lots' }));
  expect(screen.getByText('Lots of FG-MIX7-500G')).toBeVisible();
  fireEvent.change(screen.getByRole('textbox', { name: /Search/ }), { target: { value: 'zzz' } });
  fireEvent.click(screen.getByRole('button', { name: 'Show all products' }));
  expect(names()).toHaveLength(25);
});
