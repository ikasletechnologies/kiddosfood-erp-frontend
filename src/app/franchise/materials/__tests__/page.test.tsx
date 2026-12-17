import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  user: { role: "FRANCHISE_ADMIN", franchiseId: "b1" } as any,
  getAll: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock("@/lib/api", () => ({
  rawMaterialsApi: {
    getAll: mocks.getAll,
    create: mocks.create,
    update: mocks.update,
  },
}));

vi.mock("react-hot-toast", () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  },
}));

import FranchiseMaterialsPage from "../page";

const SAMPLE_MATERIALS = [
  {
    id: "m1",
    name: "Sunflower Oil",
    sku: "RM-SUN-1L",
    unit: "L",
    category: "RAW_MATERIAL",
    currentStock: 25,
    minimumStock: 10,
    hsnCode: "151211",
    gstRate: 5,
    costPrice: 145,
    isActive: true,
  },
  {
    id: "m2",
    name: "Standee Pouch",
    sku: "PK-PH-250",
    unit: "PCS",
    category: "PACKAGING",
    currentStock: 4,
    minimumStock: 20,
    hsnCode: "392329",
    gstRate: 18,
    costPrice: 3.5,
    isActive: true,
  },
];

describe("FranchiseMaterialsPage", () => {
  beforeEach(() => {
    mocks.user = { role: "FRANCHISE_ADMIN", franchiseId: "b1" };
    mocks.getAll.mockResolvedValue({ data: SAMPLE_MATERIALS });
    mocks.create.mockResolvedValue({ data: { id: "m3" } });
    mocks.update.mockResolvedValue({ data: { id: "m1" } });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows the Super Admin guidance line and no table when logged in as SUPER_ADMIN", () => {
    mocks.user = { role: "SUPER_ADMIN" };

    render(<FranchiseMaterialsPage />);

    expect(
      screen.getByText("Pick a branch on Purchase Orders to work in its books.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(mocks.getAll).not.toHaveBeenCalled();
  });

  it("renders error state with Retry and reloads on retry", async () => {
    mocks.getAll.mockRejectedValueOnce({ response: { data: { error: "Server unavailable" } } });

    render(<FranchiseMaterialsPage />);

    expect(await screen.findByText("Server unavailable")).toBeInTheDocument();
    expect(mocks.getAll).toHaveBeenCalledWith(true, undefined, "FINISHED_GOOD");

    mocks.getAll.mockResolvedValueOnce({ data: SAMPLE_MATERIALS });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Sunflower Oil")).toBeInTheDocument();
    expect(mocks.getAll).toHaveBeenCalledTimes(2);
  });

  it("renders empty state when branch has no materials yet", async () => {
    mocks.getAll.mockResolvedValue({ data: [] });

    render(<FranchiseMaterialsPage />);

    expect(
      await screen.findByText("No materials yet. Add the first one to order it from a vendor.")
    ).toBeInTheDocument();
  });

  it("renders table columns and supports client-side search", async () => {
    render(<FranchiseMaterialsPage />);

    expect(await screen.findByText("Sunflower Oil")).toBeInTheDocument();
    expect(screen.getByText("RM-SUN-1L")).toBeInTheDocument();
    expect(screen.getByText("151211")).toBeInTheDocument();
    expect(screen.getByText("5%")).toBeInTheDocument();
    expect(screen.getByText("Standee Pouch")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search materials"), {
      target: { value: "Pouch" },
    });

    expect(screen.queryByText("Sunflower Oil")).toBeNull();
    expect(screen.getByText("Standee Pouch")).toBeInTheDocument();
  });

  it("creates a material with numeric fields, valid category, no opening stock field, and reloads", async () => {
    render(<FranchiseMaterialsPage />);
    await screen.findByText("Sunflower Oil");

    fireEvent.click(screen.getByRole("button", { name: /Add Material/i }));

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Stock comes in through a Goods Receipt. Finished products come from HQ.")
    ).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/opening stock/i)).toBeNull();

    fireEvent.change(within(dialog).getByLabelText(/Material Name/i), {
      target: { value: "Paper Napkin" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Unit/i), {
      target: { value: "PACK" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Category/i), {
      target: { value: "PACKAGING" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Minimum Stock/i), {
      target: { value: "12" },
    });
    fireEvent.change(within(dialog).getByLabelText(/HSN Code/i), {
      target: { value: "481830" },
    });
    fireEvent.change(within(dialog).getByLabelText(/GST %/i), {
      target: { value: "12" },
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mocks.create).toHaveBeenCalledWith({
        name: "Paper Napkin",
        unit: "PACK",
        category: "PACKAGING",
        minimumStock: 12,
        hsnCode: "481830",
        gstRate: 12,
      });
    });

    await waitFor(() => {
      expect(mocks.getAll).toHaveBeenCalledTimes(2);
    });
  });

  it("disables Save while saving and displays server error text inside the modal", async () => {
    let rejectCreate!: (err: any) => void;
    mocks.create.mockImplementation(
      () =>
        new Promise((_res, rej) => {
          rejectCreate = rej;
        })
    );

    render(<FranchiseMaterialsPage />);
    await screen.findByText("Sunflower Oil");

    fireEvent.click(screen.getByRole("button", { name: /Add Material/i }));
    const dialog = screen.getByRole("dialog");

    fireEvent.change(within(dialog).getByLabelText(/Material Name/i), {
      target: { value: "Coriander" },
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    const savingBtn = within(dialog).getByRole("button", { name: /Saving/i });
    expect(savingBtn).toBeDisabled();

    rejectCreate({ response: { data: { error: "Duplicate material name in branch" } } });

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Duplicate material name in branch"
    );
    expect(within(dialog).getByRole("button", { name: "Save" })).not.toBeDisabled();
  });

  it("opens Edit modal prefilled and calls rawMaterialsApi.update with numeric values", async () => {
    render(<FranchiseMaterialsPage />);
    await screen.findByText("Sunflower Oil");

    const row = screen.getByText("Sunflower Oil").closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: /Edit/i }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText(/Material Name/i)).toHaveValue("Sunflower Oil");

    fireEvent.change(within(dialog).getByLabelText(/Minimum Stock/i), {
      target: { value: "15" },
    });
    fireEvent.change(within(dialog).getByLabelText(/GST %/i), {
      target: { value: "18" },
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mocks.update).toHaveBeenCalledWith("m1", {
        name: "Sunflower Oil",
        unit: "L",
        category: "RAW_MATERIAL",
        minimumStock: 15,
        hsnCode: "151211",
        gstRate: 18,
      });
    });

    await waitFor(() => {
      expect(mocks.getAll).toHaveBeenCalledTimes(2);
    });
  });
});
