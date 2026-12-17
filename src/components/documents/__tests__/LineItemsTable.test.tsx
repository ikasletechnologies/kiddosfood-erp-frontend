import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import LineItemsTable from "../LineItemsTable";

const mocks = vi.hoisted(() => ({
  branchId: null as string | null,
  purchaseType: "ALL",
  getAllMaterials: vi.fn(async () => ({ data: [] })),
}));

vi.mock("@/components/branch/BranchScope", () => ({
  usePurchaseBranch: () => mocks.branchId,
}));

vi.mock("@/context/PurchaseOrderContext", () => ({
  usePurchaseOrder: () => ({
    items: [{ id: "1", materialId: "", name: "", quantity: 0, unit: "KG", price: 0, gstRate: 0 }],
    addItem: vi.fn(),
    removeItem: vi.fn(),
    updateItem: vi.fn(),
    getVendorPrice: () => null,
    selectedVendor: null,
    setSelectedVendor: vi.fn(),
    autoFilledIds: new Set(),
    setAutoFilledIds: vi.fn(),
    purchaseType: mocks.purchaseType,
    isBulkPurchase: false,
  }),
}));

vi.mock("@/lib/api", () => ({
  rawMaterialsApi: {
    getAll: mocks.getAllMaterials,
  },
  productsApi: {
    getBulkNames: vi.fn(async () => ({ data: [] })),
  },
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ children, ...props }: any) => <a {...props}>{children}</a>,
}));

vi.mock("@/components/modules/inventory/AddMaterialDrawer", () => ({
  default: () => null,
}));

describe("LineItemsTable branch filtering", () => {
  beforeEach(() => {
    mocks.branchId = null;
    mocks.purchaseType = "ALL";
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('calls rawMaterialsApi.getAll(false, undefined, undefined) for "ALL" at HQ', async () => {
    render(<LineItemsTable />);

    await waitFor(() => {
      expect(mocks.getAllMaterials).toHaveBeenCalledWith(false, undefined, undefined);
    });
  });

  it('excludes FINISHED_GOOD for "ALL" when a purchase branch is set', async () => {
    mocks.branchId = "branch-1";
    render(<LineItemsTable />);

    await waitFor(() => {
      expect(mocks.getAllMaterials).toHaveBeenCalledWith(false, undefined, "FINISHED_GOOD");
    });
  });
});
