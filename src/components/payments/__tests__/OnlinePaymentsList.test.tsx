// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { onlinePaymentsApi } from "@/lib/online-payment";
import { OnlinePaymentsList } from "../OnlinePaymentsList";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("offers no refund for a counter bill that was saved: it needs a Sales Return", async () => {
  const row = (id: string, purpose: string, status: string) => ({ id, purpose, status, mode: "test", amount: 105, description: id, createdAt: "2026-12-24T09:00:00Z" });
  vi.spyOn(onlinePaymentsApi, "list").mockResolvedValue({ data: { items: [row("billed", "COUNTER_BILL", "POSTED"), row("stuck", "COUNTER_BILL", "PAID"), row("invoice", "INVOICE", "POSTED")], total: 3, pageSize: 20, problems: 1 } } as any);
  render(<OnlinePaymentsList hq />);
  const refund = (text: string) => within(screen.getByText(text).closest("li")!).queryByRole("button", { name: "Refund" });
  await screen.findByText("billed");
  expect(refund("billed")).toBeNull();
  expect(refund("stuck")).not.toBeNull();
  expect(refund("invoice")).not.toBeNull();
});
