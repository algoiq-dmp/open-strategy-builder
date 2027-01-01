import { apiGet, apiPost } from "@/api/client";

/** Live market feed payloads from the Strategy Factory backend Lakshmi Algo WebSocket connector. */
export interface LiveMarketHeartbeat {
  enabled?: boolean;
  intervalSeconds?: number;
  maxMissedPings?: number;
  graceSeconds?: number;
  disconnectAfterSeconds?: number;
  idleTimeoutSeconds?: number;
}

export interface LiveMarketSubscription {
  exchange: number;
  lvl: number;
  feedSegment: string;
  token: string;
}

export interface LiveMarketStatus {
  enabled: boolean;
  shouldConnect: boolean;
  connected: boolean;
  socketState: string;
  url: string;
  protocolVersion: string | null;
  expectedProtocolVersion: string;
  protocolAligned: boolean;
  server: string | null;
  serverVersion: string | null;
  heartbeat: LiveMarketHeartbeat | null;
  exchanges: unknown;
  lastConnectedUtc: string | null;
  lastMessageUtc: string | null;
  lastTickUtc: string | null;
  lastTickAgeSeconds: number | null;
  lastMessageAgeSeconds: number | null;
  messagesReceived: number;
  ticksReceived: number;
  latestTickCount: number;
  subscriptions: LiveMarketSubscription[];
  pendingRequestCount: number;
  lastError: string;
  lastWarning: { code?: string; message?: string; graceSeconds?: number; atUtc: string } | null;
  lastAck: { requestId?: string; action?: string; alreadySubscribed?: boolean; atUtc: string } | null;
  lastNack: { requestId?: string; action?: string; errorCode?: string; message?: string; atUtc: string } | null;
  reconnectAttempts: number;
  reconnectDelaySeconds: number;
  autoSubscribeDefaults: boolean;
  staleAfterSeconds: number;
}

export interface LiveMarketQuote {
  symbol: string;
  name: string;
  exchange: number;
  feedSegment: string;
  token: string;
  price: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  prevClose: number;
  volume: number;
  updatedAt: string;
  feedTime: string | null;
  receivedAt: string | null;
  sequence: number | null;
  ageSeconds: number | null;
  stale: boolean;
  source: "LAKSHMI_WS";
}

export interface LiveMarketTick {
  exchange: number;
  feedSegment: string;
  token: string;
  type: 100 | 101;
  sequence: number | null;
  feedTime: string | null;
  receivedAt: string | null;
  ltt: string | null;
  ltp: number | null;
  change: number | null;
  changePer: number | null;
  volume: number | null;
  oi: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  pClose: number | null;
  payload: unknown;
  storedAtUtc: string;
}

export interface LiveMarketOptionQuote {
  token: string;
  exchange: number;
  feedSegment: string;
  symbol: string;
  underlying: string | null;
  expiry: string | null;
  strike: number | null;
  side: string | null;
  lotSize: number | null;
  price: number;
  change: number;
  changePercent: number;
  oi: number;
  volume: number;
  open: number;
  high: number;
  low: number;
  prevClose: number;
  updatedAt: string;
  feedTime: string | null;
  receivedAt: string | null;
  sequence: number | null;
  ageSeconds: number | null;
  stale: boolean;
  source: "LAKSHMI_WS";
}

export interface LiveMarketSnapshot {
  capturedAtUtc: string;
  status: LiveMarketStatus;
  quotes: LiveMarketQuote[];
  options?: LiveMarketOptionQuote[];
  ticks: LiveMarketTick[];
}

export interface LiveSubscribeRequest {
  exchange?: number;
  lvl: 1 | 2;
  feedSegment: "IX_CM" | "CM" | "FO" | "CD";
  token: string | number;
  subscribe: boolean;
}

export const LiveMarketDataService = {
  getStatus: () => apiGet<LiveMarketStatus>("/market-data/live/status", { timeout: 4000 }),
  getTicks: () => apiGet<{ count: number; ticks: LiveMarketTick[] }>("/market-data/live/ticks", { timeout: 4000 }),
  getQuotes: () => apiGet<{ count: number; quotes: LiveMarketQuote[] }>("/market-data/live/quotes", { timeout: 4000 }),
  getSnapshot: () => apiGet<LiveMarketSnapshot>("/market-data/live/snapshot", { timeout: 4000 }),
  subscribe: (request: LiveSubscribeRequest) => apiPost("/market-data/live/subscribe", request, { timeout: 4000 }),
  connect: () => apiPost<LiveMarketStatus>("/market-data/live/connect", {}, { timeout: 4000 }),
  disconnect: () => apiPost<LiveMarketStatus>("/market-data/live/disconnect", {}, { timeout: 4000 }),
};
