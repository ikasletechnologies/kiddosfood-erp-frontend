import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

const getLogs = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ auditApi: { getLogs } }));
vi.mock("@/components/auth/RequireSuperAdmin", () => ({ default: ({ children }: any) => <>{children}</> }));

import AuditLogsPage from "../page";

const log = (n: number, extra = {}) => ({
  id: `log-${n}`, userId: "u1", action: "STOCK_ADJUSTMENT", entityType: "INVENTORY", entityId: `item-${n}`,
  createdAt: new Date().toISOString(), user: { fullName: "Asha", role: "SUPER_ADMIN" }, franchise: null,
  details: { before: { stock: 0 }, after: { stock: 100, note: "Counted", actor: { userId: "u1" } } }, ...extra,
});

describe("Audit Logs", () => {
  beforeEach(() => getLogs.mockReset());

  it("shows a change as before → after, without the actor block", async () => {
    getLogs.mockResolvedValue({ data: [log(1)] });
    render(<AuditLogsPage />);
    fireEvent.click((await screen.findAllByText("View"))[0]);
    expect(screen.getByText("0 → 100")).toBeInTheDocument();
    expect(screen.getByText("Counted")).toBeInTheDocument();
    expect(screen.queryByText("actor:")).not.toBeInTheDocument();
  });

  it("shows 100 rows at a time", async () => {
    getLogs.mockResolvedValue({ data: Array.from({ length: 150 }, (_, i) => log(i)) });
    render(<AuditLogsPage />);
    const more = await screen.findByText("Show more (50 left)");
    expect(screen.getAllByText("View")).toHaveLength(100);
    fireEvent.click(more);
    expect(screen.getAllByText("View")).toHaveLength(150);
  });

  it("asks the server for the picked day, midnight to midnight local time", async () => {
    getLogs.mockResolvedValue({ data: [log(1)] });
    render(<AuditLogsPage />);
    await screen.findAllByText("View");
    getLogs.mockClear();
    fireEvent.change(screen.getByDisplayValue("All Time"), { target: { value: "Yesterday" } });
    await waitFor(() => expect(getLogs).toHaveBeenCalledTimes(2));
    const day = new Date(); day.setDate(day.getDate() - 1); day.setHours(0, 0, 0, 0);
    expect(getLogs.mock.calls[0][0].startDate).toBe(day.toISOString());
  });
});
