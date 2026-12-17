import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ returns: vi.fn() }));
vi.mock("@/lib/api", () => ({
  purchaseReturnsApi: { getAll: mocks.returns },
  vendorsApi: { getAll: async () => ({ data: [] }) },
  settingsApi: { getCompanyProfile: async () => ({ data: null }) },
}));
vi.mock("@/components/documents/GSTInvoice", () => ({ default: () => null }));
import Page from "../page";

afterEach(cleanup);

it("lists the server's purchase returns with goods value plus GST", async () => {
  const now = new Date().toISOString();
  mocks.returns.mockResolvedValue({ data: [
    { id: "1", returnNumber: "PR-1", createdAt: now, vendorId: "v", vendor: { name: "Alpha Traders" }, reason: "Debit Note 1", returnSource: "MANUAL", status: "PENDING", refundAmount: 100, taxableValue: 100, taxAmount: 5, items: [] },
    { id: "2", returnNumber: "PR-2", createdAt: now, vendorId: "v", vendor: { name: "Beta Traders" }, reason: "Damaged", returnSource: "GRN_REJECTION", status: "COMPLETED", refundAmount: 40, items: [] },
  ] });
  render(<Page />);
  const first = (await screen.findByText("PR-1")).closest("tr")!;
  expect(first).toHaveTextContent("Debit Note");
  expect(first).toHaveTextContent("₹105.00₹0.00₹105.00");
  expect(screen.getByText("PR-2").closest("tr")!).toHaveTextContent("₹40.00₹40.00₹0.00");
});
