import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import GSTInvoice from "../GSTInvoice";
import { settingsApi } from "@/lib/api/user.api";

vi.mock("@/lib/api/user.api", () => ({
  settingsApi: {
    getCompanyProfile: vi.fn(),
    updateCompanyProfile: vi.fn(),
  },
}));

const HQ_DETAILS = {
  name: "HQ Kitchen",
  address: "100 HQ Road, Mumbai",
  gstin: "27HQGST1234A1Z5",
  state: "Maharashtra",
  email: "hq@example.com",
  phone: "9999999999",
};

const SAMPLE_ORDER = {
  id: "ord-1",
  poNumber: "INV-2026-0001",
  createdAt: "2026-04-01T00:00:00.000Z",
  stateOfSupply: "Karnataka",
  items: [
    {
      itemName: "Baby Cereal",
      quantity: 2,
      price: 100,
      gstRate: 5,
    },
  ],
};

const SAMPLE_VENDOR = {
  name: "Customer One",
  address: "Bengaluru",
  state: "Karnataka",
  gstin: "29CUST1111B1Z1",
};

describe("GSTInvoice with sellerFranchiseId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("prints the branch GSTIN and not HQ GSTIN when sellerFranchiseId is provided", async () => {
    vi.mocked(settingsApi.getCompanyProfile).mockResolvedValue({
      data: {
        name: "Bengaluru Branch",
        address: "12 MG Road, Bengaluru",
        gstin: "29BRNCH5678C1Z9",
        state: "Karnataka",
        email: "blr@example.com",
        phone: "8888888888",
      },
    } as any);

    render(
      <GSTInvoice
        order={SAMPLE_ORDER}
        vendor={SAMPLE_VENDOR}
        companyDetails={HQ_DETAILS}
        sellerFranchiseId="branch-1"
        onClose={() => {}}
      />
    );

    await waitFor(() => {
      expect(settingsApi.getCompanyProfile).toHaveBeenCalledWith("branch-1");
    });

    expect(await screen.findByText("29BRNCH5678C1Z9")).toBeInTheDocument();
    expect(screen.getByText("Bengaluru Branch")).toBeInTheDocument();
    expect(screen.queryByText("27HQGST1234A1Z5")).not.toBeInTheDocument();
    // Seller state (Karnataka) matches stateOfSupply (Karnataka), so CGST/SGST is rendered
    expect(screen.getAllByText("CGST").length).toBeGreaterThan(0);
    expect(screen.getAllByText("SGST").length).toBeGreaterThan(0);
  });

  it("does not fall back to HQ GSTIN when fetching branch details fails", async () => {
    vi.mocked(settingsApi.getCompanyProfile).mockRejectedValue(new Error("Network error"));

    render(
      <GSTInvoice
        order={SAMPLE_ORDER}
        vendor={SAMPLE_VENDOR}
        companyDetails={HQ_DETAILS}
        sellerFranchiseId="branch-missing"
        onClose={() => {}}
      />
    );

    await waitFor(() => {
      expect(settingsApi.getCompanyProfile).toHaveBeenCalledWith("branch-missing");
    });

    expect(screen.queryByText("27HQGST1234A1Z5")).not.toBeInTheDocument();
  });
});
