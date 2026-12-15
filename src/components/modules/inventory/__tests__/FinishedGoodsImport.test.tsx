import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import FinishedGoodsStockClient from "../FinishedGoodsStockClient";

const mocks = vi.hoisted(() => ({ bulkImport: vi.fn(), empty: () => Promise.resolve({ data: [] }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ children, ...props }: any) => <a {...props}>{children}</a> }));
vi.mock("@/components/ui/Modal", () => ({ Modal: ({ isOpen, children, footer }: any) => (isOpen ? <div role="dialog">{children}{footer}</div> : null) }));
vi.mock("../FinishedGoodsLowStockSettings", () => ({
  useFinishedGoodsLowStock: () => ({}), FinishedGoodsLowStockNotice: () => null, FinishedGoodsStockBadge: () => null,
}));
vi.mock("@/lib/api", () => {
  const list = { getAll: mocks.empty };
  return {
    default: { get: mocks.empty }, productsFullApi: { ...list, bulkImport: mocks.bulkImport }, franchiseProductRequestsApi: list,
    franchiseOrdersApi: list, franchiseApi: list, rawMaterialsApi: list, recallApi: { quarantineSummary: mocks.empty },
    lotPricingApi: { listProducts: () => Promise.resolve({ data: { products: [] } }) },
  };
});

describe("Finished goods price list import", () => {
  afterEach(cleanup);
  it("previews and sends both franchise prices, then reports updated prices", async () => {
    mocks.bulkImport.mockResolvedValue({ data: { success: 1, updated: [{}], duplicates: [], invalid: [] } });
    const { container } = render(<FinishedGoodsStockClient />);
    const csv = "S. No,Category,Name,Weight,Local Franchisee,Upcountry Franchisee,MRP\n1,Spice Blends,IDLI PODI,100,42.25,48,80\n2,Cold pressed oil,GROUNDNUT OIL,500 ML,95,110,150\n";
    const bytes = new TextEncoder().encode(csv);
    const file = new File([bytes], "prices.csv");
    Object.defineProperty(file, "arrayBuffer", { value: async () => bytes.buffer });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });

    expect(await screen.findByText("₹42.25")).toBeInTheDocument();
    expect(screen.getByText("₹48")).toBeInTheDocument();
    expect(screen.getByText("FG-IDLI-100G")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /already include GST/ }));
    fireEvent.click(screen.getByRole("button", { name: "Import 2 Items" }));

    expect(await screen.findByText("1 Prices updated")).toBeInTheDocument();
    await waitFor(() => expect(mocks.bulkImport).toHaveBeenCalledTimes(1));
    const [rows, options] = mocks.bulkImport.mock.calls[0];
    expect(rows[0]).toMatchObject({ name: "IDLI PODI", size: "100", unit: "G", franchisePrice: 42.25, upcountryFranchisePrice: 48, mrp: 80 });
    expect(rows[1]).toMatchObject({ size: "500", unit: "ML" });
    expect(options).toEqual({ channelPricesIncludeGst: true });
  });
});
