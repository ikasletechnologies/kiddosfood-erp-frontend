import { describe, expect, it } from "vitest";
import { sanitizeCsvCell } from "../export/exportHelpers";

describe("sanitizeCsvCell", () => {
  it.each(["=1+1", "+SUM(A1:A2)", "-cmd", "@name", "\tformula", "\rformula"])(
    "neutralizes spreadsheet formula text %j",
    value => expect(sanitizeCsvCell(value)).toContain("'" + value),
  );

  it("keeps real negative numbers numeric", () => {
    expect(sanitizeCsvCell(-12.5)).toBe("-12.5");
    expect(sanitizeCsvCell("-12.50")).toBe("-12.50");
  });
});
