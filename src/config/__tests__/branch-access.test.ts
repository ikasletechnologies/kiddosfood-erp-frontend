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

describe("Franchise PROCUREMENT navigation and access", () => {
  it("has a PROCUREMENT section with all branch-open purchase routes", () => {
    const section = franchiseMenuSections.find((s) => s.title === "PROCUREMENT");
    expect(section).toBeDefined();
    expect(section!.items.map((item) => item.href)).toEqual([
      "/vendors",
      "/purchases/orders",
      "/purchases/grn",
      "/purchases/invoices",
      "/purchases/returns",
      "/purchases/requests",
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

describe("Franchise menu follows the HQ menu", () => {
  it("shows the shared sections in HQ's order", () => {
    const hq = SUPER_ADMIN_SIDEBAR.map((s) => (s.title === "FRANCHISE" ? "HEAD OFFICE" : s.title));
    const branch = franchiseMenuSections.map((s) => s.title);
    expect(branch).toEqual(hq.filter((title) => title !== "WEBSITE" && title !== "FORMULATION" && title !== "PRODUCTION"));
  });

  it("shows shared pages with HQ's label and order inside each section", () => {
    for (const section of franchiseMenuSections) {
      const hqItems = SUPER_ADMIN_SIDEBAR.find((s) => s.title === section.title)?.items ?? [];
      const shared = section.items.filter((i) => hqItems.some((h) => h.href === i.href));
      expect(shared.map((i) => i.label), section.title).toEqual(
        hqItems.filter((h) => shared.some((i) => i.href === h.href)).map((h) => h.label)
      );
    }
  });
});

describe("Product Requests navigation entries", () => {
  it("places Product Requests before Product Orders in franchise HEAD OFFICE with FRANCHISE_ADMIN role", () => {
    const section = franchiseMenuSections.find((s) => s.title === "HEAD OFFICE");
    expect(section).toBeDefined();
    const reqIdx = section!.items.findIndex((i) => i.href === "/franchise/requests");
    expect(section!.items[reqIdx + 1].href).toBe("/franchise-orders");
    expect(section!.items[reqIdx]).toMatchObject({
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
