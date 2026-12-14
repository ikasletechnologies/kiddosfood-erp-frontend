import { describe, expect, it } from "vitest";
import { filledPOLines, isBlankPOLine, poLineErrors } from "../po-lines";

const filled = (n: number) => ({ materialId: `m${n}`, quantity: 250, price: 25 });
const blank = { materialId: "", quantity: 0, price: 0 };

describe("PO form lines", () => {
  it("an extra empty row does not block saving and is not sent", () => {
    const lines = [filled(1), filled(2), blank];
    expect(poLineErrors(lines)).toEqual([]);
    expect(filledPOLines(lines)).toEqual([filled(1), filled(2)]);
    expect(isBlankPOLine(blank)).toBe(true);
  });

  it("only blank rows -> at least one item required", () => {
    expect(poLineErrors([blank])).toEqual(["Please add at least one item"]);
    expect(poLineErrors([])).toEqual(["Please add at least one item"]);
  });

  it("a partly filled row must be completed, with its row number", () => {
    expect(poLineErrors([filled(1), { materialId: "m2", quantity: 0, price: 25 }])).toEqual(["Row 2: quantity must be greater than zero."]);
    expect(poLineErrors([filled(1), { materialId: "", quantity: 5, price: 0 }])).toEqual([
      "Row 2: select a material (or remove the row).",
      "Row 2: enter a unit price greater than zero.",
    ]);
  });
});
