import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import RawMaterialStockClient from "../RawMaterialStockClient";

const mocks = vi.hoisted(() => ({ getAll: vi.fn(), create: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: { role: "SUPER_ADMIN" } }) }));
vi.mock("@/components/ui/Modal", () => ({ Modal: ({ isOpen, children, footer }: any) => (isOpen ? <div role="dialog">{children}{footer}</div> : null) }));
vi.mock("@/lib/api", () => ({ rawMaterialsApi: { getAll: mocks.getAll, create: mocks.create } }));

async function importFile(csv: string, button: string) {
  const { container } = render(<RawMaterialStockClient />);
  const bytes = new TextEncoder().encode(csv);
  const file = new File([bytes], "raw.csv");
  Object.defineProperty(file, "arrayBuffer", { value: async () => bytes.buffer });
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  fireEvent.click(await screen.findByRole("button", { name: button }));
}

describe("Raw material import", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.create.mockResolvedValue({ data: {} }); });
  afterEach(cleanup);

  it("adds only materials the ERP does not have, once each", async () => {
    mocks.getAll.mockResolvedValue({ data: [{ id: "1", name: "IDLI  rice", unit: "kg", category: "RAW_MATERIAL", sku: "RM-1" }] });
    await importFile("Name,Unit\nIdli rice,kg\nMethi,kg\nmethi ,kg\n", "Import 3 Items");

    expect(await screen.findByText("1 item imported")).toBeInTheDocument();
    expect(screen.getByText("2 already in the ERP, not added again.")).toBeInTheDocument();
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.create.mock.calls[0][0]).toMatchObject({ name: "Methi", unit: "kg" });
  });

  it("imports nothing when the existing materials cannot be read", async () => {
    mocks.getAll.mockRejectedValue(new Error("offline"));
    await importFile("Name,Unit\nMethi,kg\n", "Import 1 Items");
    expect(await screen.findByRole("button", { name: "Import 1 Items" })).toBeInTheDocument();
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
