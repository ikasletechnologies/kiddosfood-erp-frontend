import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';

const mocks = vi.hoisted(() => ({ getAll: vi.fn(), save: vi.fn(), toast: vi.fn() }));
vi.mock('@/lib/api/inventory.api', () => ({ gstDetailsApi: { getAll: mocks.getAll, save: mocks.save } }));
vi.mock('@/context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.toast }) }));
vi.mock('@/lib/data/hsn_all.json', () => ({ default: [{ hsn: '0901', description: 'Coffee' }] }));
import HsnGstClient from '../HsnGstClient';
import { readHsn, readSheet } from '@/lib/hsn-gst';

const items = [
  { sku: 'FG-COFF-1KG', name: 'Coffee', category: 'FINISHED_GOOD', hsnCode: '', gstRate: 5 },
  { sku: 'FG-MURU-1KG', name: 'Murukku', category: 'FINISHED_GOOD', hsnCode: '2106', gstRate: 5 },
  { sku: 'RM-SALT', name: 'Salt', category: 'RAW_MATERIAL', hsnCode: '', gstRate: 5 },
];
beforeEach(() => { mocks.getAll.mockResolvedValue({ data: items }); mocks.save.mockResolvedValue({ data: { updated: 2, aboveMrp: ['Coffee'] } }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('reads a sheet: restores the lost zero, keeps blanks, and reports bad rows', () => {
  expect(readHsn(901)).toBe('0901');
  expect(readHsn('2106 90 99')).toBe('21069099');
  const { edits, problems } = readSheet([
    { SKU: 'fg-coff-1kg', 'HSN Code': 901, 'GST %': '' },
    { SKU: 'FG-MURU-1KG', 'HSN Code': '', 'GST %': 5 },
    { SKU: 'RM-SALT', 'HSN Code': '2501', 'GST %': 0 },
    { SKU: 'NOPE', 'HSN Code': '2501', 'GST %': 5 },
    { SKU: 'RM-SALT', 'HSN Code': '9999', 'GST %': 5 },
  ], items);
  expect(edits).toEqual({ 'FG-COFF-1KG': { hsnCode: '0901' }, 'RM-SALT': { hsnCode: '2501', gstRate: 0 } });
  expect(problems).toHaveLength(2);
  expect(readSheet([{ SKU: 'FG-COFF-1KG', HSN: '12', GST: 18 }, { SKU: 'FG-MURU-1KG', HSN: '', GST: 7 }], items)).toMatchObject({ edits: {}, problems: [expect.stringContaining('HSN'), expect.stringContaining('GST')] });
});

it('an upload only fills the table; Save sends just the changes', async () => {
  render(<HsnGstClient />);
  await screen.findByText('Coffee');
  const sheet = XLSX.utils.aoa_to_sheet([['SKU', 'HSN Code', 'GST %'], ['FG-COFF-1KG', 901, 5], ['RM-SALT', '2501', '0%'], ['BAD', '2501', 5]]);
  const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'S');
  const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
  fireEvent.change(screen.getByLabelText('HSN and GST file'), { target: { files: [{ arrayBuffer: async () => bytes }] } });
  await screen.findByRole('button', { name: 'Save (2)' });
  expect(mocks.save).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('SKU BAD is not in the item list');
  expect(screen.queryByText('Murukku')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Save (2)' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith([{ sku: 'FG-COFF-1KG', hsnCode: '0901' }, { sku: 'RM-SALT', hsnCode: '2501', gstRate: 0 }]));
  expect(await screen.findByText(/above the MRP/)).toBeVisible();
});

it('typing: a short code is not saved, and undoing a change removes it', async () => {
  render(<HsnGstClient />);
  const hsn = await screen.findByLabelText('HSN code of Murukku FG-MURU-1KG');
  fireEvent.change(hsn, { target: { value: '210' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save (1)' }));
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.toast).toHaveBeenCalledWith(expect.stringContaining('HSN'), 'error');
  fireEvent.change(screen.getByLabelText('HSN code of Murukku FG-MURU-1KG'), { target: { value: '2106' } });
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
});
