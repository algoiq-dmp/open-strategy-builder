import { apiGet, apiPost, apiPut } from "./client";

export interface KuberAlphaIntegrationStatus {
  provider: "kuber-alpha";
  baseUrl: string;
  username: string;
  serviceId: string;
  hasPassword: boolean;
  hasApiKey: boolean;
  configured: boolean;
  source: "saved" | "environment" | "none";
  updatedAt: string | null;
  updatedBy: string | null;
  handshakeUrl: string | null;
}

export interface SaveKuberAlphaIntegrationInput {
  baseUrl?: string;
  username?: string;
  password?: string;
  serviceId?: string;
  apiKey?: string;
}

export interface HandshakeLegResult {
  ok: boolean;
  status: number;
  serviceId?: string | null;
  latencyMs: number;
  message: string;
  username?: string | null;
  role?: string | null;
}

export interface KuberAlphaHandshakeTestResult {
  ok: boolean;
  testedAt: string;
  login: HandshakeLegResult;
  sfToKa: HandshakeLegResult;
  kaToSf: HandshakeLegResult | null;
  error: string | null;
}

export const IntegrationSettingsService = {
  getKuberAlpha: () =>
    apiGet<KuberAlphaIntegrationStatus>("/integration-settings/kuber-alpha"),
  saveKuberAlpha: (input: SaveKuberAlphaIntegrationInput) =>
    apiPut<KuberAlphaIntegrationStatus>(
      "/integration-settings/kuber-alpha",
      input,
    ),
  testKuberAlphaHandshake: () =>
    apiPost<KuberAlphaHandshakeTestResult>(
      "/integration-settings/kuber-alpha/handshake",
      {},
      { timeout: 20000 },
    ),
};
