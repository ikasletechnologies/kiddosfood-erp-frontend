import { describe, it, expect } from "vitest";
import { isHqOnlyPath } from "../branch-access";
import { SUPER_ADMIN_SIDEBAR, franchiseMenuSections } from "../navigation";

describe("isHqOnlyPath", () => {
  it("matches all HQ-only prefixes and exact paths", () => {
    const hqPaths = [
      "/production",
      "/production/batches",
      "/packaging",
      "/packaging/queue",
      "/recipes",
      "/hr",
      "/payroll",
      "/admin",
      "/admin/users",
      "/audit",
      "/audit/logs",
      "/central-warehouse",
      "/banking",
      "/banking/accounts",
      "/vendors/leads",
      "/purchases/rfq",
      "/purchases/qc",
      "/purchases/hire-vendors",
      "/sales/set-price",
      "/settings/company",
      "/franchise/warehouses",
      "/franchise/warehouses/w1",
      "/franchise/payments",
      "/franchise/supplier-ledger",
      "/franchise/business-owners",
      "/setup",
      "/franchise",
    ];
    for (const path of hqPaths) {
      expect(isHqOnlyPath(path), path).toBe(true);
    }
  });

  it("keeps open routes and non-matching prefixes accessible", () => {
    const openPaths = [
      "/vendors",
      "/purchases",
      "/purchases/orders",
      "/purchases/grn",
      "/accounting/payables",
      "/franchise/materials",
      "/purchases/inward",
      "/purchases/inward/123",
      "/franchise/stock",
      "/franchise/dashboard",
      "/franchise/requests",
      "/franchise/dealers",
      "/franchise/bank-accounts",
      "/franchise-orders",
      "/productionx",
      "/pos",
      "/sales/invoices",
      "/reports",
      "/profile/agency",
    ];
    for (const path of openPaths) {
      expect(isHqOnlyPath(path), path).toBe(false);
    }
  });
});

describe("Franchise PURCHASE navigation and access", () => {
  it("has a PURCHASE section with all branch-open purchase routes", () => {
    const section = franchiseMenuSections.find((s) => s.title === "PURCHASE");
    expect(section).toBeDefined();
    expect(section!.items.map((item) => item.href)).toEqual([
      "/vendors",
      "/franchise/materials",
      "/purchases/requests",
      "/purchases/orders",
      "/purchases/grn",
      "/purchases/invoices",
      "/purchases/returns",
      "/purchases/debit-notes",
    ]);
  });

  it("keeps every path in franchiseMenuSections accessible to branches", () => {
    for (const section of franchiseMenuSections) {
      for (const item of section.items) {
        expect(isHqOnlyPath(item.href), item.href).toBe(false);
        for (const child of item.children ?? []) {
          expect(isHqOnlyPath(child.href), child.href).toBe(false);
        }
      }
    }
  });
});

describe("Product Requests navigation entries", () => {
  it("places Product Requests first in franchise STOCK PROCUREMENT with FRANCHISE_ADMIN role", () => {
    const section = franchiseMenuSections.find((s) => s.title === "STOCK PROCUREMENT");
    expect(section).toBeDefined();
    expect(section!.items[0]).toMatchObject({
      label: "Product Requests",
      href: "/franchise/requests",
      roles: ["FRANCHISE_ADMIN"],
    });
  });

  it("places Product Requests just before Franchise Orders in SUPER_ADMIN FRANCHISE section", () => {
    const section = SUPER_ADMIN_SIDEBAR.find((s) => s.title === "FRANCHISE");
    expect(section).toBeDefined();
    const items = section!.items;
    const reqIdx = items.findIndex((i) => i.href === "/franchise/requests");
    const ordIdx = items.findIndex((i) => i.href === "/franchise-orders");
    expect(reqIdx).toBeGreaterThanOrEqual(0);
    expect(ordIdx).toBe(reqIdx + 1);
    expect(items[reqIdx]).toMatchObject({
      label: "Product Requests",
      href: "/franchise/requests",
      roles: ["SUPER_ADMIN"],
    });
  });
});
