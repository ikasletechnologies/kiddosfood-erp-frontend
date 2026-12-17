import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  branchId: null as string | null,
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  rawMaterialsGetAll: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/components/branch/BranchScope", () => ({
  usePurchaseBranch: () => mocks.branchId,
}));

vi.mock("@/lib/api", () => ({
  default: {
    get: mocks.apiGet,
    post: mocks.apiPost,
    patch: mocks.apiPatch,
  },
  rawMaterialsApi: {
    getAll: mocks.rawMaterialsGetAll,
  },
}));

vi.mock("react-hot-toast", () => ({
  toast: {
    error: mocks.toastError,
    success: vi.fn(),
  },
}));

import PurchaseRequestsPage from "../page";

describe("PurchaseRequestsPage", () => {
  beforeEach(() => {
    mocks.branchId = null;
    mocks.apiGet.mockResolvedValue({ data: [] });
    mocks.rawMaterialsGetAll.mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("loads /api/inventory for HQ", async () => {
    render(<PurchaseRequestsPage />);

    await waitFor(() => {
      expect(mocks.apiGet).toHaveBeenCalledWith("/api/inventory");
    });
    expect(mocks.rawMaterialsGetAll).not.toHaveBeenCalled();
  });

  it("loads rawMaterialsApi.getAll excluding FINISHED_GOOD when a purchase branch is set", async () => {
    mocks.branchId = "branch-1";
    render(<PurchaseRequestsPage />);

    await waitFor(() => {
      expect(mocks.rawMaterialsGetAll).toHaveBeenCalledWith(false, undefined, "FINISHED_GOOD");
    });
    expect(mocks.apiGet).not.toHaveBeenCalledWith("/api/inventory");
  });

  it("shows server error toast when loading fails", async () => {
    mocks.apiGet.mockRejectedValueOnce({ response: { data: { error: "Could not load PRs" } } });

    render(<PurchaseRequestsPage />);

    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith("Could not load PRs");
    });
  });
});
