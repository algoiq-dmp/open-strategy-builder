import { apiGet, resolveApiBase } from "@/api/client";

export type IntegrationDocCategory = "Vega" | "Lakshmi" | "Integration";

export interface IntegrationDocInfo {
  key: string;
  category: IntegrationDocCategory;
  title: string;
  relativePath: string;
  fileName: string;
  fileType: string;
  viewable: boolean;
  size: number;
  md5: string;
  available: boolean;
}

export interface IntegrationDocsResponse {
  generatedAtUtc: string;
  documents: IntegrationDocInfo[];
}

export interface IntegrationDocContent {
  key: string;
  category: IntegrationDocCategory;
  title: string;
  relativePath: string;
  fileType: string;
  size: number;
  md5: string;
  content: string;
}

export function listIntegrationDocs() {
  return apiGet<IntegrationDocsResponse>("/integration-docs");
}

export function getIntegrationDocContent(key: string) {
  return apiGet<IntegrationDocContent>(`/integration-docs/${encodeURIComponent(key)}/content`, {
    timeout: 15000,
  });
}

export function integrationDocDownloadUrl(key: string): string {
  return `${resolveApiBase()}/integration-docs/${encodeURIComponent(key)}/download`;
}
