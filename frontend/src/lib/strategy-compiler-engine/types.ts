export type InputMethod = "TEXT" | "VOICE" | "DOCUMENT" | "CHAT";
export type SessionStatus = "DRAFT" | "COLLECTING" | "ANALYZING" | "ARCHITECTING" | "GENERATING" | "VALIDATING" | "COMPLETE" | "ERROR";
export type MessageRole = "USER" | "AI" | "SYSTEM";
export type MessageType = "QUESTION" | "ANSWER" | "ANALYSIS" | "SUGGESTION" | "DIAGRAM" | "SYSTEM";
export type RequirementCategory = "MARKET" | "EXPIRY" | "FAMILY" | "ENTRY" | "EXIT" | "RISK" | "ADJUSTMENT" | "PORTFOLIO" | "OBJECTIVE";
export type RequirementStatus = "PENDING" | "COLLECTED" | "CONFIRMED";
export type KnowledgeCategory = "STRATEGY" | "PATTERN" | "RULE" | "LESSON" | "TEMPLATE" | "ARCHITECTURE" | "MISTAKE";
export type KnowledgeSource = "COMPILER" | "MANUAL" | "IMPORT";
export type LLMProvider = "openai" | "anthropic" | "gemini" | "deepseek";
export type LLMTask =
  | "REQUIREMENT_ANALYSIS"
  | "STRATEGY_ARCHITECTURE"
  | "RULE_GENERATION"
  | "DOCUMENTATION"
  | "VALIDATION"
  | "IMPROVEMENT"
  | "COMPARISON"
  | "EXPLAIN"
  | "CHAT";

export interface CompilerSession {
  id: string;
  title: string;
  status: SessionStatus;
  inputType: InputMethod;
  inputRaw?: string;
  aiModel: string;
  aiProvider: LLMProvider;
  generatedStrategy?: Record<string, unknown>;
  packagePath?: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompilerMessage {
  id: string;
  sessionId: string;
  role: MessageRole;
  content: string;
  messageType: MessageType;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface CompilerRequirement {
  id: string;
  sessionId: string;
  category: RequirementCategory;
  field: string;
  label: string;
  value?: string;
  status: RequirementStatus;
  questionsAsked: string[];
  createdAt: string;
}

export interface KnowledgeEntry {
  id: string;
  title: string;
  category: KnowledgeCategory;
  content: string;
  tags: string[];
  source: KnowledgeSource;
  sourceSessionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LLMProviderConfig {
  name: LLMProvider;
  displayName: string;
  models: string[];
  apiKeyEnv: string;
  defaultModel: string;
  enabled: boolean;
}

export interface PromptTemplate {
  id: string;
  task: LLMTask;
  systemPrompt: string;
  outputSchema: Record<string, unknown>;
  temperature: number;
  maxTokens: number;
  examples: { input: string; output: string }[];
  fallbackPrompt: string;
}

export interface LLMRequest {
  provider: LLMProvider;
  model: string;
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  temperature?: number;
  maxTokens?: number;
  responseFormat?: "text" | "json_object";
}

export interface LLMResponse {
  content: string;
  model: string;
  provider: LLMProvider;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  latency: number;
}

export interface RequirementSpec {
  category: RequirementCategory;
  field: string;
  label: string;
  type: "STRING" | "NUMBER" | "BOOLEAN" | "ENUM" | "ARRAY" | "OBJECT";
  options?: string[];
  required: boolean;
  dependsOn?: string[];
  questionTemplate: string;
  validationFn?: (value: unknown) => boolean;
}

export interface ConversationState {
  sessionId: string;
  messages: CompilerMessage[];
  requirements: CompilerRequirement[];
  collectedPercent: number;
  waitingForAI: boolean;
}

export interface StrategyArchitecture {
  family: string;
  direction: string;
  legs: ArchLeg[];
  riskModel: string;
  stateMachine: StateMachineState[];
  decisionTree: DecisionNode;
}

export interface ArchLeg {
  legNumber: number;
  action: string;
  side: string;
  strikeMethod: string;
  strikeDistance?: number;
  quantity: number;
  description: string;
}

export interface StateMachineState {
  id: string;
  label: string;
  transitions: { to: string; condition: string }[];
}

export interface DecisionNode {
  id: string;
  label: string;
  type: "DECISION" | "ACTION" | "TERMINAL";
  branches?: { condition: string; node: DecisionNode }[];
  action?: string;
}
