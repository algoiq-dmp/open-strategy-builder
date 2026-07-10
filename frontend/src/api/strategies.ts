import { apiGet, apiPost, apiPut, apiDelete } from "./client";
import type { Strategy } from "@/types";

export interface StrategyListItem {
  id: string;
  name: string;
  description: string | null;
  family: string | null;
  status: string;
  version: string;
  owner: string | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  dna?: any;
  legs?: any[];
}

export function listStrategies(params?: { status?: string; search?: string }) {
  const query = params ? `?${new URLSearchParams(params as any).toString()}` : "";
  return apiGet<StrategyListItem[]>(`/strategies${query}`);
}

export function getStrategy(id: string) {
  return apiGet<Strategy>(`/strategies/${id}`);
}

export function createStrategy(data: Partial<Strategy>) {
  return apiPost<Strategy>("/strategies", data);
}

export function updateStrategy(id: string, data: Partial<Strategy>) {
  return apiPut<Strategy>(`/strategies/${id}`, data);
}

export function deleteStrategy(id: string) {
  return apiDelete(`/strategies/${id}`);
}

export function duplicateStrategy(id: string) {
  return apiPost<Strategy>(`/strategies/${id}/duplicate`);
}

export function updateStrategyStatus(id: string, status: string) {
  return apiPut<Strategy>(`/strategies/${id}/status`, { status });
}

export function getFamilies() {
  return apiGet<any[]>("/strategies/families");
}

export function getFamilyDefaults(family: string) {
  return apiGet<any>(`/strategies/families/${family}/defaults`);
}
