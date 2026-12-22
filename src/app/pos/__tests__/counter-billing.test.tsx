import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ get: vi.fn(), checkout: vi.fn(), create: vi.fn(), search: vi.fn(), print: vi.fn(), company: vi.fn(), error: vi.fn(), user: { role: 'SUPER_ADMIN' } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: m.user }) }));
vi.mock('react-hot-toast', () => ({ toast: { error: m.error, success: vi.fn() } }));
vi.mock('@/lib/api/base', () => ({ default: { get: m.get, post: vi.fn() } }));
vi.mock('@/lib/profit-estimate', () => ({ canViewCost: () => false, signedMoney: String, toneOf: () => '', useProfitEstimate: () => ({ estimate: null, loading: false }) }));
vi.mock('@/components/sales/LotSelector', () => ({ default: () => null, LotLineControl: () => null }));
vi.mock('@/lib/pos-receipt', async (real) => ({ ...(await real<any>()), printReceiptHtml: m.print }));
vi.mock('@/lib/api', () => ({
  customersApi: { create: m.create, search: m.search }, dealersApi: {}, franchiseApi: {}, salesApi: {}, franchiseOrdersApi: {},
  accountsApi: { getAll: async () => ({ data: [{ id: 'cash', name: 'Cash Counter', type: 'CASH', balance: 0 }] }) },
  posApi: { checkout: m.checkout }, settingsApi: { getCompanyProfile: m.company },
}));
import Page from '../page';

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null });
  m.get.mockImplementation(async (url: string) => ({ data: url === '/api/products' ? [{ id: 'p1', name: 'Millet Mix', sku: 'MM-1', sellingPrices: { CUSTOMER: 500 }, taxPercent: 0, currentStock: 50 }] : [] }));
  m.search.mockResolvedValue({ data: [] });
  m.create.mockImplementation(async (d: any) => ({ data: { id: 'c1', ...d } }));
  m.company.mockResolvedValue({ data: { name: 'Kiddos Shop', gstin: '33ABCDE1234F1Z5' } });
  m.print.mockReturnValue(true);
  m.checkout.mockImplementation(async (d: any) => ({ data: {
    id: 'o1', invoiceNum: 'INV-1', subTotal: 500, taxAmount: 0, discountAmount: 0, totalAmount: 500,
    paymentStatus: d.creditSale ? 'PARTIAL' : 'PAID', payments: [{ paidAmount: Math.min(d.paidAmount, 500) }],
  } }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const open = async () => {
  render(<Page />);
  await waitFor(() => expect(m.get).toHaveBeenCalledWith('/api/products', expect.anything()));
  const box = screen.getByPlaceholderText(/Search products by name/);
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: 'Millet' } });
  fireEvent.mouseDown(await screen.findByRole('option', { name: /Millet Mix/ }));
  fireEvent.click(screen.getByRole('option', { name: /Millet Mix/ }));
  await screen.findByText('MM-1');
};
const receive = (v: string) => fireEvent.change(screen.getByLabelText('Cash received'), { target: { value: v } });
const save = () => fireEvent.click(screen.getByRole('button', { name: /Save & Print/ }));
const addCustomer = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'New Customer' }));
  fireEvent.change(screen.getByLabelText(/Phone Number/), { target: { value: '9876543210' } });
  fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Ravi' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save & Select' }));
  await screen.findByText('Ravi');
};

it('saves and prints in one press, with the change to return on the bill', async () => {
  await open();
  receive('600');
  expect(screen.getByText('Return to customer').parentElement).toHaveTextContent('₹100');
  save();
  await waitFor(() => expect(m.print).toHaveBeenCalledTimes(1));
  const html = m.print.mock.calls[0][0];
  for (const t of ['Kiddos Shop', '33ABCDE1234F1Z5', 'INV-1', '₹600.00', 'Change Returned', '₹100.00']) expect(html).toContain(t);
  expect(m.checkout.mock.calls[0][0]).not.toHaveProperty('creditSale');
});

it('Ctrl+P on a saved bill prints again and never saves a second bill', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Exact' }));
  save();
  await waitFor(() => expect(m.print).toHaveBeenCalledTimes(1));
  await act(async () => { fireEvent.keyDown(window, { key: 'p', ctrlKey: true }); });
  await waitFor(() => expect(m.print).toHaveBeenCalledTimes(2));
  expect(m.checkout).toHaveBeenCalledTimes(1);
});

it('a walk-in cannot leave a balance', async () => {
  await open();
  receive('300');
  expect(screen.getByText('Receivable').parentElement).toHaveTextContent('₹200');
  save();
  expect(m.error).toHaveBeenCalledWith(expect.stringContaining('₹200 is still to be received'));
  expect(m.checkout).not.toHaveBeenCalled();
});

it('a new customer needs only name and phone, and the balance is saved against them', async () => {
  await open();
  await addCustomer();
  expect(m.create).toHaveBeenCalledWith({ name: 'Ravi', phone: '9876543210', gstType: 'Unregistered/Consumer' });
  receive('300');
  save();
  await waitFor(() => expect(m.checkout).toHaveBeenCalledWith(expect.objectContaining({ creditSale: true, paidAmount: 300, customerId: 'c1' })));
  await waitFor(() => expect(m.print.mock.calls[0][0]).toMatch(/BALANCE DUE<\/span><span>₹200\.00/));
});

it('a phone number already saved offers that customer instead of a duplicate', async () => {
  m.search.mockResolvedValue({ data: [{ id: 'old', name: 'Old Ravi', phone: '9876543210' }] });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'New Customer' }));
  fireEvent.change(screen.getByLabelText(/Phone Number/), { target: { value: '9876543210' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Use Old Ravi' }));
  expect(m.create).not.toHaveBeenCalled();
  expect(screen.getByText('Old Ravi')).toBeInTheDocument();
});

it('a failed save keeps the form open with the reason', async () => {
  m.create.mockRejectedValue({ response: { data: { error: 'Another customer already uses this phone number or email.' } } });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'New Customer' }));
  fireEvent.change(screen.getByLabelText(/Phone Number/), { target: { value: '9876543210' } });
  fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'Ravi' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save & Select' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Another customer already uses');
  expect(screen.getByLabelText('Name *')).toHaveValue('Ravi');
});

it('Exact follows the total when another item is added', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Exact' }));
  fireEvent.click(screen.getByRole('button', { name: '+' }));
  expect(screen.getByLabelText('Cash received')).toHaveValue(1000);
  expect(screen.getByText('Fully paid')).toBeInTheDocument();
});
