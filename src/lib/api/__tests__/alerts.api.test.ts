import { expect, it, vi } from "vitest";
import api from "../base";
import { alertsApi } from "../alerts.api";

// The backend serves alerts under /api/alerts; a path without /api is a 404.
it("calls every alerts endpoint under /api/alerts", () => {
  const get = vi.spyOn(api, "get").mockResolvedValue({ data: {} } as any);
  const patch = vi.spyOn(api, "patch").mockResolvedValue({ data: {} } as any);
  const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} } as any);
  alertsApi.getAlerts();
  alertsApi.getSummary();
  alertsApi.markAsRead("a1");
  alertsApi.markAllAsRead();
  alertsApi.reconcile();
  const urls = [get, patch, post].flatMap((spy) => spy.mock.calls.map((call) => call[0]));
  expect(urls).toEqual(["/api/alerts", "/api/alerts/summary", "/api/alerts/a1/read", "/api/alerts/mark-all-read", "/api/alerts/reconcile"]);
});
