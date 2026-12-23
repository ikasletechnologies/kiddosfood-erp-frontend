import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ load: vi.fn(), preview: vi.fn(), save: vi.fn(), toast: vi.fn() }));
vi.mock('@/context/ToastContext', () => ({ useToast: () => ({ showToast: mocks.toast }) }));
vi.mock('@/lib/api', () => ({ salesApi: { getInvoiceForEdit: mocks.load, previewInvoiceEdit: mocks.preview, updateInvoice: mocks.save } }));
import EditInvoiceModal from '../EditInvoiceModal';

const invoice = {
  id: 'i1', stamp: 's1', invoiceNum: 'INV-7', partyName: 'Ravi Stores', partyNameEditable: false, linesLocked: null, counterBill: false,
  received: 50, finalAmount: 210, roundOffEnabled: true, stateOfSupply: 'Tamil Nadu', description: '', notes: '', termsAndConditions: '',
  items: [{ id: 'l1', productId: 'p1', productName: 'Mango Pickle', unit: 'PC', quantity: 2, price: 100, discountPct: 3.3333, lotNumber: null, dispatchedQty: 0 }],
};
const products = [{ id: 'p2', name: 'Lime Pickle', sku: 'LP' }];
const onSaved = vi.fn();
const open = async (over: any = {}) => {
  mocks.load.mockResolvedValue({ data: { ...invoice, ...over } });
  render(<EditInvoiceModal invoiceId="i1" products={products} onClose={vi.fn()} onSaved={onSaved} />);
  await screen.findByLabelText('Quantity of Mango Pickle');
};
const press = async () => { await act(async () => { fireEvent.click(screen.getByText('Save Changes')); }); };

beforeEach(() => {
  mocks.preview.mockResolvedValue({ data: { finalAmount: 420, items: [{ price: 100, discountPct: 3.3333, taxAmount: 20, totalAmount: 420 }] } });
  mocks.save.mockResolvedValue({ data: {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('shows the server total for a new quantity and saves it, leaving the untouched discount alone', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Quantity of Mango Pickle'), { target: { value: '4' } });
  await waitFor(() => expect(screen.getByTestId('edit-invoice-total').textContent).toBe('₹420.00'));
  await press();
  expect(mocks.save).toHaveBeenCalledWith('i1', expect.objectContaining({ stamp: 's1', items: [{ id: 'l1', quantity: 4 }] }));
  expect(onSaved).toHaveBeenCalledWith('i1');
});

it('saves a note without sending the products or asking for totals', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Call first' } });
  await press();
  expect(mocks.preview).not.toHaveBeenCalled();
  expect(mocks.save.mock.calls[0][1]).toMatchObject({ notes: 'Call first' });
  expect(mocks.save.mock.calls[0][1].items).toBeUndefined();
});

it('shows why a change is refused and does not let it be saved', async () => {
  mocks.preview.mockRejectedValue({ response: { data: { message: 'Already received' } } });
  await open();
  fireEvent.change(screen.getByLabelText('Quantity of Mango Pickle'), { target: { value: '1' } });
  expect((await screen.findByRole('alert')).textContent).toBe('Already received');
  expect((screen.getByText('Save Changes') as HTMLButtonElement).disabled).toBe(true);
});

it('adds a product and removes one; the last one cannot go', async () => {
  await open();
  fireEvent.click(screen.getByLabelText('Remove Mango Pickle'));
  expect((await screen.findByRole('alert')).textContent).toMatch(/at least one product/);
  const search = screen.getByRole('combobox', { name: 'Add product' });
  fireEvent.focus(search);
  fireEvent.change(search, { target: { value: 'lime' } });
  fireEvent.click(await screen.findByRole('option', { name: /Lime Pickle/ }));
  await waitFor(() => expect(mocks.preview).toHaveBeenCalledWith('i1', expect.objectContaining({ items: [{ productId: 'p2', quantity: 1 }] })));
});

it('locks products but not notes when the server says so', async () => {
  await open({ linesLocked: 'Goods were returned on this invoice.' });
  expect((screen.getByLabelText('Quantity of Mango Pickle') as HTMLInputElement).disabled).toBe(true);
  expect(screen.queryByRole('combobox', { name: 'Add product' })).toBeNull();
  expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).disabled).toBe(false);
});
