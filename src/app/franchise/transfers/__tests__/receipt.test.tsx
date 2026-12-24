import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import Transfers from "../page";

const api = vi.hoisted(() => ({
  getAll: vi.fn().mockResolvedValue({ data: [] }),
  getTransfers: vi.fn(),
  completeTransfer: vi.fn().mockResolvedValue({ data: { status: "SHIPPED" } }),
}));
vi.mock("@/lib/api", () => ({ franchiseApi: api, inventoryApi: {} }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { role: "FRANCHISE_ADMIN", franchiseId: "B" } }) }));
vi.mock("@/context/ToastContext", () => ({ useToast: () => ({ showToast: vi.fn() }) }));

test("a failed refresh allows retry and the recipient submits cumulative quantities", async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const shipment = {
    id: "ship", status: "SHIPPED", fromBranchId: "A", toBranchId: "B", createdAt: "2026-12-24",
    items: [{ id: "line", quantity: 10, receivedQty: 3, inventoryItem: { name: "Pack", unit: "PC" } }],
  };
  api.getTransfers.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ data: [
    shipment, { ...shipment, id: "out", fromBranchId: "B", toBranchId: "A" },
  ] });
  render(<Transfers />);
  fireEvent.click(await screen.findByText("Retry"));
  fireEvent.click(await screen.findByRole("button", { name: "Receive" }));
  const input = screen.getByRole("spinbutton");
  expect(input).toHaveAttribute("max", "7");
  fireEvent.change(input, { target: { value: "5" } });
  fireEvent.click(screen.getByText("Save receipt"));
  await waitFor(() => expect(api.completeTransfer).toHaveBeenCalledWith("ship", { line: 8 }));
});
