import { describe, it, expect } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { basePartyType, markedPrice, partyInOption, partyOptions, usePartyOption } from "@/lib/party-options";
import { partyPrice } from "@/lib/lot-pricing";

const product = { customerPrice: 100, franchisePrice: 70, basePrice: 90, sellingPrices: { UPCOUNTRY_FRANCHISE: 65, WHITE_LABEL: "50.00" } };

describe("party options", () => {
  it("HQ gets five types; a branch only its own two", () => {
    expect(partyOptions(false).map(o => o.label)).toEqual(["Customer", "Dealer", "Franchise", "Upcountry Franchise", "White Label"]);
    expect(partyOptions(true).map(o => o.value)).toEqual(["CUSTOMER", "DEALER"]);
  });

  it("documents keep the base type", () => {
    expect(basePartyType("UPCOUNTRY_FRANCHISE")).toBe("FRANCHISE");
    expect(basePartyType("WHITE_LABEL")).toBe("CUSTOMER");
    expect(basePartyType("DEALER")).toBe("DEALER");
  });

  it("each party is listed under exactly one option", () => {
    expect(partyInOption("FRANCHISE", { isUpcountry: true })).toBe(false);
    expect(partyInOption("UPCOUNTRY_FRANCHISE", { isUpcountry: true })).toBe(true);
    expect(partyInOption("CUSTOMER", { isWhiteLabel: true })).toBe(false);
    expect(partyInOption("CUSTOMER", {})).toBe(true);
  });

  it("marked prices never fall back to another price", () => {
    expect(partyPrice(product, "UPCOUNTRY_FRANCHISE")).toBe(65);
    expect(partyPrice(product, "WHITE_LABEL")).toBe(50);
    expect(partyPrice(product, "FRANCHISE")).toBe(70);
    expect(partyPrice({ customerPrice: 100, basePrice: 90 }, "WHITE_LABEL")).toBeNull();
    expect(markedPrice({ customerPrice: 100 }, "UPCOUNTRY_FRANCHISE")).toBe(0);
  });

  it("the form follows the picked button, then the selected party's own mark", () => {
    const { result, rerender } = renderHook(({ type, party, records }: any) => usePartyOption(type, party, records), { initialProps: { type: "CUSTOMER", party: null, records: [] } as any });
    expect(result.current[0]).toBe("CUSTOMER");
    act(() => result.current[1]("WHITE_LABEL"));
    expect(result.current[0]).toBe("WHITE_LABEL");
    // A saved document's party carries only an id: its master row decides.
    rerender({ type: "FRANCHISE", party: { id: "f1", name: "Salem" }, records: [{ id: "f1", isUpcountry: true }] });
    expect(result.current[0]).toBe("UPCOUNTRY_FRANCHISE");
    rerender({ type: "CUSTOMER", party: { id: "c1", raw: { id: "c1", isWhiteLabel: false } }, records: [] });
    expect(result.current[0]).toBe("CUSTOMER");
  });
});
