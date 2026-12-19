import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }));

const getAlertsMock = vi.fn();
const getSummaryMock = vi.fn();
const markAsReadMock = vi.fn();
const markAllAsReadMock = vi.fn();
const toastErrorMock = vi.fn();

vi.mock("@/lib/api", () => ({
  alertsApi: {
    getAlerts: (...args: any[]) => getAlertsMock(...args),
    getSummary: (...args: any[]) => getSummaryMock(...args),
    markAsRead: (...args: any[]) => markAsReadMock(...args),
    markAllAsRead: (...args: any[]) => markAllAsReadMock(...args),
  },
}));
vi.mock("react-hot-toast", () => ({ toast: { error: (...args: any[]) => toastErrorMock(...args) } }));

let mockUser: any = { id: "super-1", role: "SUPER_ADMIN" };
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: mockUser }) }));

import AlertsPage from "../page";

function makeAlerts(count: number, overrides: (i: number) => any = () => ({})) {
  return Array.from({ length: count }, (_, i) => ({
    id: `alert-${i}`, type: "INVENTORY", severity: "CRITICAL",
    title: `Product ${i} is out of stock`, message: `Product ${i} needs attention`,
    createdAt: "2026-01-01T10:00:00.000Z", isRead: false,
    metadata: { category: "RAW_MATERIAL" }, ...overrides(i),
  }));
}

const respondWith = (alerts: any[]) => getAlertsMock.mockResolvedValue({ data: { data: alerts } });
// The same words also appear as badges on the alert cards; only the summary card is a <p> beside its <h3> number.
const summaryValue = (label: string) => {
  const cards = screen.getAllByText(label, { selector: "p" }).filter((p) => p.nextElementSibling?.tagName === "H3");
  expect(cards).toHaveLength(1);
  return cards[0].nextElementSibling!.textContent;
};

beforeEach(() => {
  getAlertsMock.mockReset();
  getSummaryMock.mockReset().mockResolvedValue({ data: null });
  markAsReadMock.mockReset().mockResolvedValue({ success: true });
  markAllAsReadMock.mockReset().mockResolvedValue({ success: true });
  toastErrorMock.mockReset();
  mockUser = { id: "super-1", role: "SUPER_ADMIN" };
});

afterEach(() => { cleanup(); vi.useRealTimers(); });

async function renderAndLoad() {
  const result = render(<AlertsPage />);
  await waitFor(() => expect(getAlertsMock).toHaveBeenCalled());
  await screen.findByText("Alerts & Notifications");
  return result;
}

describe("Alerts page", () => {
  it("1. 310 active inventory alerts produce correct current summary counts", async () => {
    respondWith(makeAlerts(310));
    await renderAndLoad();
    await waitFor(() => {
      expect(summaryValue("NEEDS ATTENTION")).toBe("310");
      expect(summaryValue("OUT OF STOCK")).toBe("310");
      expect(summaryValue("RUNNING LOW")).toBe("0");
      expect(summaryValue("PENDING ACTIONS")).toBe("0");
    });
  });

  it("2. Stock filter returns only inventory alerts", async () => {
    respondWith([
      ...makeAlerts(1, () => ({ id: "stock-1", title: "Raw Material Item" })),
      ...makeAlerts(1, () => ({ id: "order-1", type: "ORDER", severity: "WARNING", title: "Order Item" })),
    ]);
    await renderAndLoad();
    await waitFor(() => expect(screen.getAllByText("Mark Read")).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: /Stock \(1\)/ }));
    expect(screen.getByText("Raw Material Item")).toBeInTheDocument();
    expect(screen.queryByText("Order Item")).not.toBeInTheDocument();
  });

  it("3. Unread filter excludes an alert after it is marked read", async () => {
    respondWith(makeAlerts(2));
    await renderAndLoad();
    fireEvent.click((await screen.findAllByText("Mark Read"))[0]);
    fireEvent.click(screen.getByRole("button", { name: /Unread \(1\)/ }));
    await waitFor(() => expect(screen.getAllByText("Mark Read")).toHaveLength(1));
  });

  it("4. A zero-match filter is distinct from all-clear and leaves global summary unchanged", async () => {
    respondWith(makeAlerts(3));
    await renderAndLoad();
    await waitFor(() => expect(summaryValue("NEEDS ATTENTION")).toBe("3"));
    fireEvent.click(screen.getByRole("button", { name: /Orders \(0\)/ }));
    expect(screen.getByText("No alerts match your view")).toBeInTheDocument();
    expect(screen.queryByText("All Clear — No active alerts")).not.toBeInTheDocument();
    expect(summaryValue("NEEDS ATTENTION")).toBe("3");
    expect(summaryValue("OUT OF STOCK")).toBe("3");
  });

  it("5. Genuinely zero active alerts shows the all-clear state", async () => {
    respondWith([]);
    await renderAndLoad();
    expect(screen.getByText("All Clear — No active alerts")).toBeInTheDocument();
    expect(screen.queryByText("No alerts match your view")).not.toBeInTheDocument();
  });

  it("6. Marking one alert read persists after a simulated server refresh", async () => {
    let alerts = makeAlerts(3);
    getAlertsMock.mockImplementation(() => Promise.resolve({ data: { data: alerts } }));
    markAsReadMock.mockImplementation((id: string) => {
      alerts = alerts.map((a) => a.id === id ? { ...a, isRead: true } : a);
      return Promise.resolve({ success: true });
    });
    const user = userEvent.setup();
    const { unmount } = await renderAndLoad();
    await user.click((await screen.findAllByText("Mark Read"))[0]);
    await waitFor(() => expect(screen.getAllByText("Mark Read")).toHaveLength(2));
    unmount();
    await renderAndLoad();
    await waitFor(() => expect(screen.getAllByText("Mark Read")).toHaveLength(2));
    expect(markAsReadMock).toHaveBeenCalledWith("alert-0");
  });

  it("7. Mark All Read persists after a simulated server refresh", async () => {
    let alerts = makeAlerts(5);
    getAlertsMock.mockImplementation(() => Promise.resolve({ data: { data: alerts } }));
    markAllAsReadMock.mockImplementation(() => {
      alerts = alerts.map((a) => ({ ...a, isRead: true }));
      return Promise.resolve({ success: true });
    });
    const user = userEvent.setup();
    const { unmount } = await renderAndLoad();
    await user.click(screen.getByRole("button", { name: /Mark All Read/i }));
    await waitFor(() => expect(screen.queryByText("Mark Read")).not.toBeInTheDocument());
    unmount();
    await renderAndLoad();
    await waitFor(() => expect(screen.queryByText("Mark Read")).not.toBeInTheDocument());
  });

  it("8. Unread count decreases correctly when marking alerts read", async () => {
    respondWith(makeAlerts(5));
    const user = userEvent.setup();
    await renderAndLoad();
    await user.click((await screen.findAllByText("Mark Read"))[0]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Unread (4)" })).toBeInTheDocument());
  });

  it("9. Reading alerts does not change active operational summary counts", async () => {
    respondWith(makeAlerts(5));
    const user = userEvent.setup();
    await renderAndLoad();
    await user.click(screen.getByRole("button", { name: /Mark All Read/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Unread (0)" })).toBeInTheDocument());
    expect(summaryValue("NEEDS ATTENTION")).toBe("5");
    expect(summaryValue("OUT OF STOCK")).toBe("5");
  });

  it("10. Refresh does not create duplicate alert rows", async () => {
    respondWith(makeAlerts(4));
    const user = userEvent.setup();
    await renderAndLoad();
    await waitFor(() => expect(screen.getAllByText("Mark Read")).toHaveLength(4));
    await user.click(screen.getByTitle("Refresh alerts"));
    await waitFor(() => expect(getAlertsMock).toHaveBeenCalledTimes(2));
    expect(screen.getAllByText("Mark Read")).toHaveLength(4);
  });

  it("11. Search sends one trimmed API request after the debounce", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    respondWith(makeAlerts(2));
    render(<AlertsPage />);
    await vi.waitFor(() => expect(getAlertsMock).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText("Search alerts"), { target: { value: "  Product 1  " } });
    await vi.advanceTimersByTimeAsync(300);
    await vi.waitFor(() => expect(getAlertsMock).toHaveBeenLastCalledWith({ search: "Product 1" }));
    expect(getAlertsMock).toHaveBeenCalledTimes(2);
  });

  it("12. Re-rendering does not create duplicate alert requests", async () => {
    respondWith(makeAlerts(2));
    const { rerender } = render(<AlertsPage />);
    await waitFor(() => expect(getAlertsMock).toHaveBeenCalledTimes(1));
    rerender(<AlertsPage />);
    rerender(<AlertsPage />);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getAlertsMock).toHaveBeenCalledTimes(1);
  });

  it("13. Clearing search returns to the unfiltered API request", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    respondWith(makeAlerts(2));
    render(<AlertsPage />);
    await vi.waitFor(() => expect(getAlertsMock).toHaveBeenCalledTimes(1));
    const search = screen.getByLabelText("Search alerts");
    fireEvent.change(search, { target: { value: "Product" } });
    await vi.advanceTimersByTimeAsync(300);
    await vi.waitFor(() => expect(getAlertsMock).toHaveBeenCalledTimes(2));
    fireEvent.change(search, { target: { value: "" } });
    await vi.advanceTimersByTimeAsync(300);
    await vi.waitFor(() => expect(getAlertsMock).toHaveBeenCalledTimes(3));
    expect(getAlertsMock).toHaveBeenLastCalledWith({});
  });

  it("14. Franchise scope is passed to alert APIs; HQ/global scope omits it", async () => {
    respondWith([]);
    mockUser = { id: "f-admin", role: "FRANCHISE_ADMIN", franchiseId: "fr-42" };
    const { unmount } = await renderAndLoad();
    expect(getAlertsMock).toHaveBeenCalledWith({ franchiseId: "fr-42" });
    expect(getSummaryMock).toHaveBeenCalledWith({ franchiseId: "fr-42" });
    unmount();
    getAlertsMock.mockClear(); getSummaryMock.mockClear();
    mockUser = { id: "super-1", role: "SUPER_ADMIN" };
    await renderAndLoad();
    expect(getAlertsMock).toHaveBeenCalledWith({});
    expect(getSummaryMock).toHaveBeenCalledWith(undefined);
  });

  it("15. Stable IDs preserve server read state when fetch order changes", async () => {
    let alerts = makeAlerts(3);
    getAlertsMock.mockImplementation(() => Promise.resolve({ data: { data: alerts } }));
    markAsReadMock.mockImplementation((id: string) => {
      alerts = alerts.map((a) => a.id === id ? { ...a, isRead: true } : a);
      return Promise.resolve({ success: true });
    });
    const user = userEvent.setup();
    const { unmount } = await renderAndLoad();
    await user.click((await screen.findAllByText("Mark Read"))[0]);
    await waitFor(() => expect(screen.getAllByText("Mark Read")).toHaveLength(2));
    unmount();
    alerts = [...alerts].reverse().concat(makeAlerts(1, () => ({ id: "alert-new" })));
    await renderAndLoad();
    await waitFor(() => expect(screen.getAllByText("Mark Read")).toHaveLength(3));
  });

  it("16. Mark-read API failure rolls back and reports an error", async () => {
    respondWith(makeAlerts(1));
    markAsReadMock.mockRejectedValue(new Error("offline"));
    const user = userEvent.setup();
    await renderAndLoad();
    await user.click(await screen.findByText("Mark Read"));
    await waitFor(() => expect(screen.getByText("Mark Read")).toBeInTheDocument());
    expect(toastErrorMock).toHaveBeenCalledWith("Failed to mark alert as read");
  });

  it("17. Mark-all failure rolls back, reports an error, and uses franchise scope", async () => {
    mockUser = { id: "f-admin", role: "FRANCHISE_ADMIN", franchiseId: "fr-42" };
    respondWith(makeAlerts(2));
    markAllAsReadMock.mockRejectedValue(new Error("offline"));
    const user = userEvent.setup();
    await renderAndLoad();
    await user.click(screen.getByRole("button", { name: /Mark All Read/i }));
    await waitFor(() => expect(screen.getAllByText("Mark Read")).toHaveLength(2));
    expect(markAllAsReadMock).toHaveBeenCalledWith({ franchiseId: "fr-42" });
    expect(toastErrorMock).toHaveBeenCalledWith("Failed to mark all alerts as read");
  });
});
