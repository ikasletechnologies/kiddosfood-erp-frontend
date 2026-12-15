import { describe, expect, it } from "vitest";
import { parseFinishedGoodsRow, previewSkus, toImportPayload } from "../finished-goods-import";

const row = (over: Record<string, unknown> = {}) => parseFinishedGoodsRow({ "S. No": 1, Category: "Spice Blends", Name: "IDLI PODI", Weight: 100, "Local Franchisee": 42.25, "Upcountry Franchisee": 48, MRP: 80, ...over });

describe("finished goods import", () => {
  it("reads both franchise prices and the MRP from the master price list", () => {
    expect(toImportPayload(row())).toEqual({
      category: "Spice Blends", name: "IDLI PODI", size: "100", unit: "G", gstPercent: undefined,
      sellingPrice: undefined, dealerPrice: undefined, franchisePrice: 42.25, upcountryFranchisePrice: 48, mrp: 80,
    });
  });
  it("takes the unit from the weight, then the Unit column, then grams", () => {
    expect(row({ Weight: "500 ML" })).toMatchObject({ size: "500", unit: "ML" });
    expect(row({ Weight: "1 L" })).toMatchObject({ size: "1", unit: "L" });
    expect(row({ Weight: 1, Unit: "kg" })).toMatchObject({ size: "1", unit: "KG" });
    expect(row({ Weight: "" })).toMatchObject({ size: "", unit: "" });
  });
  it("still reads the old template's Selling Price and accepts ₹ and commas", () => {
    expect(parseFinishedGoodsRow({ Name: "X", "Selling Price": "₹1,200.50", "GST %": "5" })).toMatchObject({ sellingPrice: "1200.50", gstPercent: "5", mrp: "", error: undefined });
  });
  it("flags a missing name and a price that is not a number", () => {
    expect(row({ Name: "" }).error).toBe("Missing name");
    expect(row({ "Local Franchisee": "abc" }).error).toBe("Local Franchise is not a valid amount");
  });
  it("gives different products that shorten to the same SKU their own number", () => {
    const rows = [
      row({ Name: "KARUPPU KAVUNI", Category: "Traditional rice", Weight: 500 }),
      row({ Name: "KARUNKURUVAI", Category: "Traditional rice", Weight: 500 }),
      row({ Name: "KARUPPU KAVUNI", Category: "Millet flakes", Weight: 500 }),
      row({ Name: "Karuppu  Kavuni", Category: "TRADITIONAL RICE", Weight: 500 }),
    ];
    expect(previewSkus(rows)).toEqual(["FG-KARU-500G", "FG-KARU2-500G", "FG-KARU3-500G", "FG-KARU-500G"]);
  });
});
