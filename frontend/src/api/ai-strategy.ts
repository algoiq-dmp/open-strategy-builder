import { apiDelete, apiGet, apiPost, apiUpload } from "./client";
import type { RiskConfig } from "./external-sources";

/**
 * Sprint 24 — typed client for the Mode 3 AI strategy builder endpoints.
 */

export type AiLanguage = "en" | "hi" | "gu";

export type AiConversationStatus =
  | "ACTIVE"
  | "CONFIGURATION_READY"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "SAVED"
  | "CANCELLED";

export type AiApprovalDecision = "APPROVED" | "REJECTED" | "CHANGES_REQUESTED";

export type FieldSource = "USER" | "AI_SUGGESTED" | "DEFAULT" | "MISSING";

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
  at: string;
  kind?: "text" | "question" | "config" | "explanation" | "saved" | "attachment";
  attachmentId?: string;
  attachmentName?: string;
}

export interface AiAttachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  kind: string;
  charCount: number;
  preview?: string;
  createdAt: string;
}

export interface AiQuestion {
  field: string;
  text: string;
}

export interface AiCondition {
  field: string;
  operator: string;
  value: string | number | boolean;
  label?: string;
  category?: string;
}

export interface AiLegDraft {
  action: "BUY" | "SELL";
  side: "CE" | "PE";
  strikeMethod: string;
  strikeDistance?: number;
  delta?: number;
  premium?: number;
  lots?: number;
  quantity?: number;
}

export interface AiStrategyDraft {
  name?: string;
  description?: string;
  strategyType?: string;
  underlying?: string;
  exchange?: string;
  segment?: string;
  expiry?: string;
  marketConditions?: string[];
  entryConditions?: AiCondition[];
  exitConditions?: AiCondition[];
  ivConditions?: Record<string, unknown>;
  deltaConditions?: Record<string, unknown>;
  strikeSelection?: { method?: string; value?: number };
  legs?: AiLegDraft[];
  quantity?: { lots?: number; quantity?: number; lotSize?: number };
  risk?: RiskConfig;
  executionPreferences?: Record<string, unknown>;
}

export interface AiStrategyLegConfig {
  legNumber: number;
  action: "BUY" | "SELL";
  side: "CE" | "PE";
  strikeMethod: string;
  strikeDistance: number;
  delta: number | null;
  premium: number | null;
  expiry: string;
  lots: number;
  quantity: number;
}

export interface AiStrategyConfiguration {
  schemaVersion: 1;
  name: string;
  description: string | null;
  strategyType: string;
  family: string;
  underlying: string;
  exchange: string;
  segment: string;
  expiry: string;
  marketConditions: string[];
  entryConditions: AiCondition[];
  exitConditions: AiCondition[];
  ivConditions: Record<string, unknown>;
  deltaConditions: Record<string, unknown>;
  strikeSelection: { method: string; value: number | null };
  legs: AiStrategyLegConfig[];
  quantity: { lots: number; quantity: number; lotSize: number | null };
  risk: RiskConfig;
  assumptions: string[];
  warnings: string[];
  unresolved: string[];
  fieldSources: Record<string, FieldSource>;
}

export interface AiValidationIssue {
  code: string;
  message: string;
  field?: string;
}

export interface AiValidationReport {
  ok: boolean;
  errors: AiValidationIssue[];
  warnings: AiValidationIssue[];
  checks: Record<string, boolean>;
  backtest: { executed: boolean; reason: string };
}

export interface AiPreview {
  generationId: string | null;
  generationNumber: number | null;
  status: AiConversationStatus;
  ready: boolean;
  missingFields: string[];
  questions: AiQuestion[];
  draft: AiStrategyDraft;
  fieldSources: Record<string, FieldSource>;
  config: AiStrategyConfiguration | null;
  validation: AiValidationReport | null;
  explanation: string | null;
  pendingApproval: boolean;
  saved: {
    strategyId: string;
    templateId: string;
    templateCode: string | null;
  } | null;
}

export interface AiApproval {
  id: string;
  decision: AiApprovalDecision;
  notes: string | null;
  configHash: string;
  decidedById: string | null;
  createdAt: string;
  strategyId: string | null;
  ruleTemplateId: string | null;
}

export interface AiSessionDetail {
  id: string;
  title: string;
  language: AiLanguage;
  status: AiConversationStatus;
  messages: AiChatMessage[];
  draft: AiStrategyDraft;
  fieldSources: Record<string, FieldSource>;
  pendingQuestions: AiQuestion[];
  assumptions: string[];
  warnings: string[];
  interpreter: "llm" | "local";
  preview: AiPreview;
  approvals: AiApproval[];
  savedStrategyId: string | null;
  savedTemplateId: string | null;
  savedTemplateCode: string | null;
  attachments?: AiAttachment[];
  createdAt: string;
  updatedAt: string;
  reply?: string;
}

export interface AiSessionSummary {
  id: string;
  title: string;
  language: AiLanguage;
  status: AiConversationStatus;
  createdAt: string;
  updatedAt: string;
  savedStrategyId: string | null;
  savedTemplateId: string | null;
  messageCount: number;
}

export function listAiSessions() {
  return apiGet<AiSessionSummary[]>("/ai-strategy/sessions");
}

export function startAiSession(input: { title?: string; language?: "auto" | AiLanguage } = {}) {
  return apiPost<AiSessionDetail>("/ai-strategy/sessions", input);
}

export function getAiSession(id: string) {
  return apiGet<AiSessionDetail>(`/ai-strategy/sessions/${id}`);
}

/** Submit requirement or answer a clarification — the backend uses the same pipeline. */
export function sendAiMessage(
  id: string,
  message: string,
  mode: "requirement" | "clarification" = "requirement",
) {
  // Live LLM reasoning models can take 30-90s; the default 8s client timeout
  // would abort a valid DeepSeek response.
  return apiPost<AiSessionDetail>(
    `/ai-strategy/sessions/${id}/${mode}`,
    { message },
    { timeout: 120000 },
  );
}

/** Upload a strategy-details file/image; backend extracts text (PDF/DOCX/OCR) and interprets it. */
export function uploadAiAttachment(id: string, file: File) {
  const formData = new FormData();
  formData.append("file", file, file.name);
  return apiUpload<AiSessionDetail & { attachment: AiAttachment }>(
    `/ai-strategy/sessions/${id}/attachments`,
    formData,
    { timeout: 180000 },
  );
}

export function deleteAiAttachment(id: string, attachmentId: string) {
  return apiDelete<AiSessionDetail>(
    `/ai-strategy/sessions/${id}/attachments/${encodeURIComponent(attachmentId)}`,
  );
}

export function generateAiConfiguration(id: string) {
  return apiPost<AiSessionDetail>(`/ai-strategy/sessions/${id}/generate`);
}

export function validateAiSession(id: string) {
  return apiPost<{
    ok: boolean;
    missingFields: string[];
    questions: AiQuestion[];
    validation: AiValidationReport | null;
  }>(`/ai-strategy/sessions/${id}/validate`);
}

export function explainAiSession(id: string) {
  return apiPost<{
    explanation: string;
    interpreter: "llm" | "local";
    session: AiSessionDetail;
  }>(`/ai-strategy/sessions/${id}/explain`, undefined, { timeout: 120000 });
}

export function submitAiApproval(
  id: string,
  input: { generationId: string; decision: AiApprovalDecision; notes?: string; acknowledgeWarnings?: boolean },
) {
  return apiPost<{ session: AiSessionDetail; approval: AiApproval; saved: boolean }>(
    `/ai-strategy/sessions/${id}/approval`,
    input,
  );
}

export function saveAiStrategy(id: string, generationId?: string) {
  return apiPost<{
    session: AiSessionDetail;
    saved: boolean;
    idempotent: boolean;
    strategyId: string;
    templateId: string;
    templateCode?: string;
  }>(`/ai-strategy/sessions/${id}/save`, generationId ? { generationId } : {});
}
