import { beforeEach, describe, expect, it } from "vitest";
import api, { isAuthLifecycleRequest } from "../api/base";

describe("401 refresh handling", () => {
  beforeEach(() => localStorage.clear());

  it("does not refresh authentication lifecycle requests", async () => {
    expect(isAuthLifecycleRequest("/api/auth/login")).toBe(true);
    expect(isAuthLifecycleRequest("/api/auth/refresh?retry=1")).toBe(true);
    expect(isAuthLifecycleRequest("/api/auth/logout")).toBe(true);
    expect(isAuthLifecycleRequest("/api/sales/orders")).toBe(false);
  });

  it("settles later 401 requests when no refresh token exists", async () => {
    const reject401 = (config: any) => Promise.reject({ config, response: { status: 401 } });
    await expect(api.get("/api/protected", { adapter: reject401 })).rejects.toBeTruthy();

    const result = await Promise.race([
      api.get("/api/protected-again", { adapter: reject401 }).then(() => "resolved", () => "rejected"),
      new Promise<string>(resolve => setTimeout(() => resolve("timeout"), 100)),
    ]);
    expect(result).toBe("rejected");
  });
});
