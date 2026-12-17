import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NewPurchaseContent } from "../PurchaseFormContent";

const mocks = vi.hoisted(() => ({
  branchId: null as string | null,
  purchaseType: "RAW_MATERIAL",
  isBulkPurchase: false,
  setPurchaseType: vi.fn(),
  setIsBulkPurchase: vi.fn(),
  getWarehouses: vi.fn(async () => ({ data: [{ id: "w1", name: "Main Warehouse" }] })),
}));

vi.mock("@/components/branch/BranchScope", () => ({
  usePurchaseBranch: () => mocks.branchId,
}));

vi.mock("@/context/PurchaseOrderContext", () => ({
  PurchaseOrderProvider: ({ children }: any) => <>{children}</>,
  usePurchaseOrder: () => ({
    poNumber: "",
    setPoNumber: vi.fn(),
    invoiceNo: "",
    setInvoiceNo: vi.fn(),
    purchaseDate: "2026-12-17",
    setPurchaseDate: vi.fn(),
    dueDate: "2027-01-01",
    setDueDate: vi.fn(),
    expectedDeliveryDate: "2026-12-20",
    setExpectedDeliveryDate: vi.fn(),
    originalExpectedDeliveryDate: "",
    warehouseId: "",
    setWarehouseId: vi.fn(),
    purchaseType: mocks.purchaseType,
    setPurchaseType: mocks.setPurchaseType,
    isBulkPurchase: mocks.isBulkPurchase,
    setIsBulkPurchase: mocks.setIsBulkPurchase,
    paymentTerms: "",
    setPaymentTerms: vi.fn(),
    advancePlan: {},
    poStatus: "DRAFT",
    discountAmount: 0,
    setDiscountAmount: vi.fn(),
    freightCost: 0,
    setFreightCost: vi.fn(),
    internalNotes: "",
    setInternalNotes: vi.fn(),
    vendorNotes: "",
    setVendorNotes: vi.fn(),
    setSelectedVendor: vi.fn(),
    isValid: true,
    errors: [],
    isSubmitting: false,
    setIsSubmitting: vi.fn(),
    selectedVendor: null,
    items: [{ id: "1", materialId: "", name: "", quantity: 0, unit: "KG", price: 0, gstRate: 0 }],
    updateItem: vi.fn(),
    totals: { subtotal: 0, appliedAdvance: 0, advanceNow: 0, balanceDue: 0 },
    notes: "",
    contextMessage: null,
    setContextMessage: vi.fn(),
  }),
}));

vi.mock("@/lib/api", () => ({
  inventoryApi: {
    getWarehouses: mocks.getWarehouses,
  },
  purchaseOrdersApi: {
    create: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/documents/DocumentHeader", () => ({ default: () => null }));
vi.mock("@/components/documents/BillingSection", () => ({ default: () => null }));
vi.mock("@/components/documents/LineItemsTable", () => ({ default: () => null }));
vi.mock("@/components/documents/DocumentSummary", () => ({ default: () => null }));
vi.mock("@/components/modals/WarehouseFormSidebar", () => ({ default: () => null }));
vi.mock("@/components/modules/purchases/PaymentTermsPanel", () => ({ default: () => null }));

describe("PurchaseFormContent branch rules", () => {
  beforeEach(() => {
    mocks.branchId = null;
    mocks.purchaseType = "RAW_MATERIAL";
    mocks.isBulkPurchase = false;
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows Finished Goods, bulk checkbox, and add warehouse options for HQ", async () => {
    mocks.purchaseType = "FINISHED_GOODS";
    render(<NewPurchaseContent />);

    await waitFor(() => expect(mocks.getWarehouses).toHaveBeenCalled());
    expect(screen.getByRole("option", { name: "Finished Goods" })).toBeInTheDocument();
    expect(screen.getByText("Purchase in Bulk (Unpacked)")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "+ Add New Warehouse..." })).toBeInTheDocument();
    expect(screen.queryByText("Finished products come from HQ. Use Product Requests.")).toBeNull();
  });

  it("hides Finished Goods, bulk checkbox, and add warehouse for a branch and switches FINISHED_GOODS to RAW_MATERIAL", async () => {
    mocks.branchId = "branch-1";
    mocks.purchaseType = "FINISHED_GOODS";

    render(<NewPurchaseContent />);

    await waitFor(() => {
      expect(mocks.setPurchaseType).toHaveBeenCalledWith("RAW_MATERIAL");
    });

    expect(screen.queryByRole("option", { name: "Finished Goods" })).toBeNull();
    expect(screen.queryByText("Purchase in Bulk (Unpacked)")).toBeNull();
    expect(screen.queryByRole("option", { name: "+ Add New Warehouse..." })).toBeNull();
    expect(
      screen.getByText("Finished products come from HQ. Use Product Requests.")
    ).toBeInTheDocument();
  });
});
