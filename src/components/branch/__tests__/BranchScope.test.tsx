import React, { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import BranchScope from "../BranchScope";
import { setActiveScope } from "@/lib/branch-scope";

const mocks = vi.hoisted(() => ({
  user: { role: "SUPER_ADMIN" } as any,
  getAllFranchises: vi.fn(),
  getGstRegistrations: vi.fn(),
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock("@/lib/api", () => ({
  franchiseApi: {
    getAll: mocks.getAllFranchises,
  },
}));

vi.mock("@/lib/api/accounting.api", () => ({
  reportsApi: {
    getGstRegistrations: mocks.getGstRegistrations,
  },
}));

describe("BranchScope", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    setActiveScope(null);
    mocks.user = { role: "SUPER_ADMIN" };
    mocks.getAllFranchises.mockResolvedValue({ data: [] });
    mocks.getGstRegistrations.mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    window.sessionStorage.clear();
    setActiveScope(null);
  });

  it("shows Head Office, active branches, and All branches for SUPER_ADMIN and remounts child on change", async () => {
    mocks.getAllFranchises.mockResolvedValue({
      data: [
        { id: "hq-1", name: "Main HQ", isHQ: true, status: "ACTIVE" },
        { id: "b1", name: "Chennai Branch", isHQ: false, status: "ACTIVE" },
        { id: "b2", name: "Closed Branch", isHQ: false, status: "DELETED" },
      ],
    });

    const onMount = vi.fn();
    function Child() {
      useEffect(() => {
        onMount();
      }, []);
      return <div>Scoped Content</div>;
    }

    render(
      <BranchScope kind="purchases">
        <Child />
      </BranchScope>
    );

    const select = screen.getByRole("combobox");
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Chennai Branch" })).toBeInTheDocument();
    });

    const options = Array.from(select.querySelectorAll("option")).map((o) => o.textContent);
    expect(options).toEqual(["Head Office", "Chennai Branch", "All branches"]);
    expect(onMount).toHaveBeenCalledTimes(1);

    fireEvent.change(select, { target: { value: "b1" } });

    expect(onMount).toHaveBeenCalledTimes(2);
  });

  it('renders no select for FRANCHISE_ADMIN when kind is "purchases"', () => {
    mocks.user = { role: "FRANCHISE_ADMIN", franchiseId: "b1" };

    render(
      <BranchScope kind="purchases">
        <div>Branch Purchases</div>
      </BranchScope>
    );

    expect(screen.getByText("Branch Purchases")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it('shows the branch GSTIN for FRANCHISE_ADMIN when kind is "gst"', async () => {
    mocks.user = { role: "FRANCHISE_ADMIN", franchiseId: "b1" };
    mocks.getGstRegistrations.mockResolvedValue({
      data: [
        {
          franchiseId: "b1",
          name: "Chennai Branch",
          gstin: "33ABCDE1234F1Z5",
          state: "Tamil Nadu",
          statutory: true,
          note: null,
        },
      ],
    });

    render(
      <BranchScope kind="gst">
        <div>GST Return</div>
      </BranchScope>
    );

    expect(await screen.findByText("Chennai Branch – GSTIN 33ABCDE1234F1Z5")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(
      "GST return figures for this GSTIN only (Tamil Nadu)."
    );
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it('shows the server note when "all" is selected for kind "gst"', async () => {
    mocks.user = { role: "SUPER_ADMIN" };
    mocks.getGstRegistrations.mockResolvedValue({
      data: [
        {
          franchiseId: "hq",
          name: "Head Office",
          gstin: "27HQGST1234A1Z5",
          state: "Maharashtra",
          statutory: true,
          note: null,
        },
        {
          franchiseId: "all",
          name: "All branches",
          gstin: null,
          state: null,
          statutory: false,
          note: "Combined totals are for management review only, not for GST filing.",
        },
      ],
    });

    render(
      <BranchScope kind="gst">
        <div>GST Return</div>
      </BranchScope>
    );

    const select = screen.getByRole("combobox");
    await waitFor(() => {
      expect(screen.getByRole("option", { name: /All branches/i })).toBeInTheDocument();
    });

    fireEvent.change(select, { target: { value: "all" } });

    expect(screen.getByRole("note")).toHaveTextContent(
      "Combined totals are for management review only, not for GST filing."
    );
  });
});
