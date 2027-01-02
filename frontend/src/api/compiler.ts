import { apiGet, apiPost, apiPut, apiDelete, apiPatch } from "./client";
import type { CompilerSession, CompilerMessage, CompilerRequirement, KnowledgeEntry } from "@/lib/strategy-compiler-engine/types";

export interface SessionListItem {
  id: string;
  title: string;
  status: string;
  inputType: string;
  createdAt: string;
  updatedAt: string;
  _count: { messages: number; requirements: number };
}

export function listSessions() {
  return apiGet<SessionListItem[]>("/compiler/sessions");
}

export function getSession(id: string) {
  return apiGet<CompilerSession & { messages: CompilerMessage[]; requirements: CompilerRequirement[] }>(`/compiler/sessions/${id}`);
}

export function createSession(data: { title: string; inputType?: string; inputRaw?: string }) {
  return apiPost<CompilerSession>("/compiler/sessions", data);
}

export function updateSession(id: string, data: Partial<CompilerSession>) {
  return apiPut<CompilerSession>(`/compiler/sessions/${id}`, data);
}

export function deleteSession(id: string) {
  return apiDelete(`/compiler/sessions/${id}`);
}

export function getSessionMessages(sessionId: string) {
  return apiGet<CompilerMessage[]>(`/compiler/sessions/${sessionId}/messages`);
}

export function sendMessage(sessionId: string, data: { content: string; role?: string; messageType?: string }) {
  return apiPost<CompilerSession & { messages: CompilerMessage[]; requirements: CompilerRequirement[] }>(`/compiler/sessions/${sessionId}/messages`, data);
}

export function getSessionRequirements(sessionId: string) {
  return apiGet<CompilerRequirement[]>(`/compiler/sessions/${sessionId}/requirements`);
}

export function updateRequirement(id: string, value: string, status?: string) {
  return apiPatch<CompilerRequirement>(`/compiler/requirements/${id}`, { value, status });
}

export function listKnowledge(category?: string) {
  const query = category ? `?category=${category}` : "";
  return apiGet<KnowledgeEntry[]>(`/compiler/knowledge${query}`);
}

export function searchKnowledge(query: string) {
  return apiGet<KnowledgeEntry[]>(`/compiler/knowledge/search?q=${encodeURIComponent(query)}`);
}

export function getKnowledge(id: string) {
  return apiGet<KnowledgeEntry>(`/compiler/knowledge/${id}`);
}

export function createKnowledge(data: { title: string; category: string; content: string; tags?: string[]; sourceSessionId?: string }) {
  return apiPost<KnowledgeEntry>("/compiler/knowledge", data);
}

export function deleteKnowledge(id: string) {
  return apiDelete(`/compiler/knowledge/${id}`);
}

export function getCompilerStats() {
  return apiGet<{ totalSessions: number; activeSessions: number; completedSessions: number; totalMessages: number; totalKnowledge: number }>("/compiler/stats");
}
