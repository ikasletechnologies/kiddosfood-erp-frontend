import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

// ERP-09: the xls button only showed a success message.
const mocks = vi.hoisted(() => ({ sheet: vi.fn(), exported: vi.fn() }));
vi.mock('@/lib/api/accounting.api', () => ({ reportsApi: { getBalanceSheet: mocks.sheet, getAccountSummary: vi.fn() } }));
vi.mock('@/lib/excelExport', () => ({ exportReportToExcel: mocks.exported }));
import BalanceSheetReport from '../components/BalanceSheetReport';
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const sheet = {
  assets: [{ name: 'Current Assets', amount: 975 }, { name: '  • Advances to Vendors', amount: 75 }, { name: '  • Inventory Stock Valuation', amount: 400 }],
  liabilities: [{ name: 'Current Liabilities', amount: 300 }],
  details: { sundryDebtors: [{ name: 'Ravi Stores', amount: 200 }], sundryCreditors: [{ name: 'Spice Co', amount: 300 }], cashBalance: 100, bankBalance: 200, upiBalance: 0, netProfit: 50 },
};

it('exports the figures on screen', async () => {
  mocks.sheet.mockResolvedValue({ data: sheet });
  render(<BalanceSheetReport reportData={null} loading={false} />);
  await screen.findAllByText('Ravi Stores');
  fireEvent.click(screen.getByRole('button', { name: /xls/ }));
  const { data } = mocks.exported.mock.calls[0][0];
  const amount = (name: string) => data.find((r: any) => r.account.trim() === name)?.amount;
  expect(amount('Total Assets')).toBe(975);
  // The rows under Current Assets add up to it, in the file and on screen.
  const parts = ['Sundry Debtors', 'Bank Accounts', 'Cash Accounts', 'UPI Accounts', 'Advances to Vendors', 'Stock in hand (at cost)'];
  expect(parts.reduce((sum, name) => sum + amount(name), 0)).toBe(amount('Current Assets'));
  expect(screen.getByText('Advances to Vendors')).toBeVisible();
  expect(screen.getByText('Stock in hand (at cost)')).toBeVisible();
  expect(amount('Total Equities & Liabilities')).toBe(350);
  expect(amount('Ravi Stores')).toBe(200);
  expect(amount('Spice Co')).toBe(300);
  expect(amount('Stock in hand (at cost)')).toBe(400);
});

it('shows an error, not a sheet of zeros, when the report fails', async () => {
  mocks.sheet.mockRejectedValue(new Error('server down'));
  render(<BalanceSheetReport reportData={null} loading={false} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load: Balance Sheet');
  expect(screen.queryByText('Total Assets')).not.toBeInTheDocument();
  mocks.sheet.mockResolvedValue({ data: sheet });
  fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
  await waitFor(() => expect(screen.getByText('Total Assets')).toBeVisible());
});
