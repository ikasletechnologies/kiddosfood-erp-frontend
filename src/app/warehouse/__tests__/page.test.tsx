// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ user: { id: "u1", role: "SUPER_ADMIN" } }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => auth }));
import { inventoryApi } from "@/lib/api";
import { WarehouseApi } from "@/lib/api/warehouse.api";
import WarehousePage from "../page";

const central = { id: "c", name: "Central Warehouse", code: "WH-001", franchiseId: "hq", franchiseName: "Headquarters" };
const raj = { id: "r", name: "Raj Store", code: "WH-007", franchiseId: "f1", franchiseName: "Raj" };
const stock = (id: string) => [{ itemId: id, itemName: `Item of ${id}`, itemSku: id, unit: "KG", batchId: "b", batchCode: "B1", status: "READY", binId: null, binCode: "Not Assigned", balance: 5 }];

beforeEach(() => {
  vi.spyOn(WarehouseApi, "getWarehouseById").mockImplementation(async (id: string) => ({ id, name: id, bins: [] }) as any);
  vi.spyOn(WarehouseApi, "getWarehouseStock").mockImplementation(async (id: string) => stock(id) as any);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("opens HQ's own warehouse as the main one and lets HQ open a branch's", async () => {
  auth.user = { id: "u1", role: "SUPER_ADMIN" };
  vi.spyOn(inventoryApi, "getWarehouses").mockImplementation((async (p: any) => ({ data: p?.scope === "FRANCHISE" ? [raj] : [central] })) as any);
  render(<WarehousePage />);
  expect(await screen.findByText("Item of c")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Central WarehouseMain");
  fireEvent.click(screen.getByRole("button", { name: /Raj Store/ }));
  expect(await screen.findByText("Item of r")).toBeTruthy();
  expect(screen.queryByText("Item of c")).toBeNull();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Raj Store");
});

it("shows a branch only its own warehouse, as the main one", async () => {
  auth.user = { id: "u2", role: "FRANCHISE_ADMIN" };
  const list = vi.spyOn(inventoryApi, "getWarehouses").mockResolvedValue({ data: [raj] } as any);
  render(<WarehousePage />);
  expect(await screen.findByText("Item of r")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Raj StoreMain");
  expect(screen.queryByRole("group", { name: "Warehouses" })).toBeNull();
  expect(list).toHaveBeenCalledTimes(1);
});

it("says loading failed instead of saying there is no warehouse", async () => {
  auth.user = { id: "u2", role: "FRANCHISE_ADMIN" };
  const list = vi.spyOn(inventoryApi, "getWarehouses").mockRejectedValueOnce(new Error("down")).mockResolvedValue({ data: [raj] } as any);
  render(<WarehousePage />);
  expect(await screen.findByText("Could not load the warehouse")).toBeTruthy();
  fireEvent.click(screen.getByTitle("Refresh stock"));
  expect(await screen.findByText("Item of r")).toBeTruthy();
  await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
});
