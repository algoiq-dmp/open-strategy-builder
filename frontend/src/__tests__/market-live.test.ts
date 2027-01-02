import { describe, it, expect, vi, beforeEach } from "vitest";

const { apiGet, apiPost } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
}));

vi.mock("@/api/client", () => ({ apiGet, apiPost }));

import { LiveMarketDataService } from "@/api/market-data";

describe("LiveMarketDataService (Lakshmi Algo WebSocket broadcast API)", () => {
  beforeEach(() => {
    apiGet.mockReset();
    apiPost.mockReset();
    apiGet.mockResolvedValue({});
    apiPost.mockResolvedValue({});
  });

  it("uses the backend live connector routes", async () => {
    await LiveMarketDataService.getStatus();
    expect(apiGet).toHaveBeenCalledWith("/market-data/live/status", { timeout: 4000 });

    await LiveMarketDataService.getSnapshot();
    expect(apiGet).toHaveBeenCalledWith("/market-data/live/snapshot", { timeout: 4000 });

    await LiveMarketDataService.getQuotes();
    expect(apiGet).toHaveBeenCalledWith("/market-data/live/quotes", { timeout: 4000 });

    await LiveMarketDataService.getTicks();
    expect(apiGet).toHaveBeenCalledWith("/market-data/live/ticks", { timeout: 4000 });
  });

  it("posts subscription and connection control requests", async () => {
    const req = { exchange: 1, lvl: 1, feedSegment: "FO", token: 12345, subscribe: true } as const;
    await LiveMarketDataService.subscribe(req);
    expect(apiPost).toHaveBeenCalledWith("/market-data/live/subscribe", req, { timeout: 4000 });

    await LiveMarketDataService.connect();
    expect(apiPost).toHaveBeenCalledWith("/market-data/live/connect", {}, { timeout: 4000 });

    await LiveMarketDataService.disconnect();
    expect(apiPost).toHaveBeenCalledWith("/market-data/live/disconnect", {}, { timeout: 4000 });
  });
});
