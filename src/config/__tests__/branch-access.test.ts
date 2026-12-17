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
      "/vendors",
      "/purchases",
      "/purchases/orders",
      "/sales/set-price",
      "/accounting/payables",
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
