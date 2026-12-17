import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ALL, HQ, applyBranchScope, setActiveScope, setScope } from "../branch-scope";

describe("applyBranchScope", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    setActiveScope(null);
  });

  afterEach(() => {
    window.sessionStorage.clear();
    setActiveScope(null);
  });

  it("adds nothing when no screen is active", () => {
    const getCfg: { method: string; url: string; params?: any } = {
      method: "get",
      url: "/api/vendors",
    };
    const postCfg: { method: string; url: string; data?: any } = {
      method: "post",
      url: "/api/vendors",
      data: { name: "Acme" },
    };

    applyBranchScope(getCfg);
    applyBranchScope(postCfg);

    expect(getCfg.params).toBeUndefined();
    expect(postCfg.data).toEqual({ name: "Acme" });
  });

  it('adds franchiseId "hq" by default to GET /api/vendors when purchases screen is active', () => {
    setActiveScope("purchases");
    const cfg: { method: string; url: string; params?: any } = {
      method: "get",
      url: "/api/vendors",
    };

    applyBranchScope(cfg);

    expect(cfg.params).toEqual({ franchiseId: HQ });
  });

  it("adds a picked branch to GET /api/purchase-orders and POST /api/vendors body, but not POST /api/purchase-orders", () => {
    setActiveScope("purchases");
    setScope("purchases", "branch-1");

    const getPoCfg: { method: string; url: string; params?: any } = {
      method: "get",
      url: "/api/purchase-orders",
    };
    const postVendorCfg: { method: string; url: string; data?: any } = {
      method: "post",
      url: "/api/vendors",
      data: { name: "Branch Vendor" },
    };
    const postPoCfg: { method: string; url: string; data?: any } = {
      method: "post",
      url: "/api/purchase-orders",
      data: { vendorId: "v1" },
    };

    applyBranchScope(getPoCfg);
    applyBranchScope(postVendorCfg);
    applyBranchScope(postPoCfg);

    expect(getPoCfg.params).toEqual({ franchiseId: "branch-1" });
    expect(postVendorCfg.data).toEqual({ name: "Branch Vendor", franchiseId: "branch-1" });
    expect(postPoCfg.data).toEqual({ vendorId: "v1" });
  });

  it('does not add "all" to a POST request', () => {
    setActiveScope("purchases");
    setScope("purchases", ALL);

    const postVendorCfg: { method: string; url: string; data?: any } = {
      method: "post",
      url: "/api/vendors",
      data: { name: "All Vendor" },
    };

    applyBranchScope(postVendorCfg);

    expect(postVendorCfg.data).toEqual({ name: "All Vendor" });
  });

  it("keeps an explicit params.franchiseId", () => {
    setActiveScope("purchases");
    setScope("purchases", "branch-1");

    const cfg: { method: string; url: string; params?: any } = {
      method: "get",
      url: "/api/vendors",
      params: { franchiseId: "explicit-branch", active: true },
    };

    applyBranchScope(cfg);

    expect(cfg.params).toEqual({ franchiseId: "explicit-branch", active: true });
  });

  it("adds only a real branch id to /api/settings/company", () => {
    setActiveScope("purchases");

    const hqCfg: { method: string; url: string; params?: any } = {
      method: "get",
      url: "/api/settings/company",
    };
    applyBranchScope(hqCfg);
    expect(hqCfg.params).toBeUndefined();

    setScope("purchases", ALL);
    const allCfg: { method: string; url: string; params?: any } = {
      method: "get",
      url: "/api/settings/company",
    };
    applyBranchScope(allCfg);
    expect(allCfg.params).toBeUndefined();

    setScope("purchases", "branch-1");
    const branchCfg: { method: string; url: string; params?: any } = {
      method: "get",
      url: "/api/settings/company",
    };
    applyBranchScope(branchCfg);
    expect(branchCfg.params).toEqual({ franchiseId: "branch-1" });
  });

  it('for kind "gst", adds franchiseId to /api/reports/gstr1 and not to /api/reports/gst-registrations', () => {
    setActiveScope("gst");
    setScope("gst", "branch-2");

    const gstr1Cfg: { method: string; url: string; params?: any } = {
      method: "get",
      url: "/api/reports/gstr1",
    };
    const regsCfg: { method: string; url: string; params?: any } = {
      method: "get",
      url: "/api/reports/gst-registrations",
    };

    applyBranchScope(gstr1Cfg);
    applyBranchScope(regsCfg);

    expect(gstr1Cfg.params).toEqual({ franchiseId: "branch-2" });
    expect(regsCfg.params).toBeUndefined();
  });
});
