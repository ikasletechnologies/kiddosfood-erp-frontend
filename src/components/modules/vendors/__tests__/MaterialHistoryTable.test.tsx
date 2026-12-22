import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import MaterialHistoryTable from '../MaterialHistoryTable';

afterEach(cleanup);
const material = (count: number) => ({
  id: 'm1', material: { name: 'Ragi', sku: 'RM-1', unit: 'KG' }, totalQuantity: 100, price: 40, totalAmount: 4200, lastUpdated: '2026-12-22',
  supplies: Array.from({ length: count }, (_, i) => ({ grnId: `g${i}`, poNumber: `PO-${i}`, grnNumber: `GRN-${i}` })),
});

it('shows the PO and GRN numbers of a material', () => {
  render(<MaterialHistoryTable materials={[material(2)]} />);
  for (const text of ['PO Number', 'GRN Number', 'PO-0', 'GRN-0', 'PO-1', 'GRN-1']) expect(screen.getByText(text)).toBeInTheDocument();
  expect(screen.queryByText(/more/)).toBeNull();
});

it('a material with many deliveries shows the latest three until opened', () => {
  render(<MaterialHistoryTable materials={[material(5)]} />);
  expect(screen.queryByText('GRN-3')).toBeNull();
  fireEvent.click(screen.getByText('+2 more'));
  expect(screen.getByText('GRN-4')).toBeInTheDocument();
  expect(screen.getByText('PO-4')).toBeInTheDocument();
});

it('still works before the server sends the numbers', () => {
  render(<MaterialHistoryTable materials={[{ ...material(0), supplies: undefined }]} />);
  expect(screen.getAllByText('—')).toHaveLength(2);
});
