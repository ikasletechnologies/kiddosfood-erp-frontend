import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import FranchiseDashboardPage from "../page";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { role: "FRANCHISE_ADMIN", franchiseId: "branch-1" } }) }));
vi.mock("@/lib/api", () => ({
  dashboardApi: { getSummary: vi.fn().mockResolvedValue({ data: { stats: {}, recentOrders: [] } }) },
  franchiseApi: { getById: vi.fn().mockResolvedValue({ data: {} }) },
}));

afterEach(cleanup);

it("opens Sale Invoice, not POS, from every invoice link", async () => {
  render(<FranchiseDashboardPage />);
  expect((await screen.findByRole("link", { name: /new invoice/i })).getAttribute("href")).toBe("/sales/invoices/new");
  expect(screen.getByRole("link", { name: /view all/i }).getAttribute("href")).toBe("/sales/invoices");
  expect(screen.getByRole("link", { name: /invoices pending/i }).getAttribute("href")).toBe("/sales/invoices");
});
