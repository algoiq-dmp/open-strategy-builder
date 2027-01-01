import { describe, it, expect } from "vitest";
import { resolveApiBase } from "@/api/client";

const CONFIGURED = "http://localhost:8031/api";

describe("resolveApiBase — host-scoped auth cookie fix (Phase 0)", () => {
  it("keeps localhost API when the page is on localhost", () => {
    expect(resolveApiBase({ hostname: "localhost", protocol: "http:" }, CONFIGURED)).toBe(
      "http://localhost:8031/api",
    );
  });

  it("uses 127.0.0.1 API when the page is on 127.0.0.1 (same cookie host)", () => {
    expect(resolveApiBase({ hostname: "127.0.0.1", protocol: "http:" }, CONFIGURED)).toBe(
      "http://127.0.0.1:8031/api",
    );
  });

  it("swaps back to localhost when configured with 127.0.0.1 and page is localhost", () => {
    expect(
      resolveApiBase({ hostname: "localhost", protocol: "http:" }, "http://127.0.0.1:8031/api"),
    ).toBe("http://localhost:8031/api");
  });

  it("handles IPv6 loopback with brackets", () => {
    expect(resolveApiBase({ hostname: "::1", protocol: "http:" }, CONFIGURED)).toBe(
      "http://[::1]:8031/api",
    );
  });

  it("rewrites LAN pages to the same LAN hostname on the API port", () => {
    expect(resolveApiBase({ hostname: "192.168.180.50", protocol: "http:" }, CONFIGURED)).toBe(
      "http://192.168.180.50:8031/api",
    );
  });

  it("respects an explicitly configured remote API origin on any page", () => {
    const remote = "https://api.example.com/api";
    expect(resolveApiBase({ hostname: "127.0.0.1", protocol: "http:" }, remote)).toBe(remote);
    expect(resolveApiBase({ hostname: "192.168.180.50", protocol: "http:" }, remote)).toBe(remote);
  });

  it("uses the TLS proxy on HTTPS pages", () => {
    expect(resolveApiBase({ hostname: "127.0.0.1", protocol: "https:" }, CONFIGURED)).toBe(
      "https://127.0.0.1:8040/api",
    );
  });

  it("returns the configured URL during SSR (no location)", () => {
    expect(resolveApiBase(null, CONFIGURED)).toBe(CONFIGURED);
  });
});
