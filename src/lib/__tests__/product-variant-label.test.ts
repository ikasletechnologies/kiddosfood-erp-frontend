import { describe, expect, it } from "vitest";
import { packSizeLabel, variantLabel } from "../product-variant-label";

describe("product variant label", () => {
  it("tells apart products that share a name", () => {
    expect(variantLabel({ sku: "FG-POON-500G", category: "TRADITIONAL RICES" })).toBe("500 G · TRADITIONAL RICES");
    expect(variantLabel({ sku: "FG-FOXT-200G", category: "NOODLES" })).not.toBe(variantLabel({ sku: "FG-FOXT2-200G", category: "PASTA" }));
  });
  it("leaves out a missing size and the system's own categories", () => {
    expect(packSizeLabel("RM-X1Y2Z")).toBe("");
    expect(variantLabel({ sku: "FG-GROU-1L", category: "Automated Sync" })).toBe("1 L");
    expect(variantLabel({ sku: null, category: null })).toBe("");
  });
});
