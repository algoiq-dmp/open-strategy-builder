import type {
  CreationMode,
  ExternalAuthType,
  ProviderSettings,
  RiskConfig,
  SourceStatus,
  TemplateStatus,
} from "@/api/external-sources";

/**
 * Sprint 23 — presentation and validation helpers shared by the Mode 1 screens.
 *
 * The backend remains the authority: these helpers exist to make forms honest
 * (same positive-number rule, same "at least one risk control" rule) and to
 * keep badge colours consistent across five pages.
 */

export type BadgeVariant =
  | "default"
  | "secondary"
  | "destructive"
  | "accent"
  | "outline"
  | "success"
  | "warning"
  | "info"
  | "neutral";

export const AUTH_TYPE_OPTIONS: Array<{ value: ExternalAuthType; label: string }> = [
  { value: "API_KEY", label: "API key" },
  { value: "JWT_LOGIN", label: "JWT login (username + password)" },
  { value: "OAUTH2_CLIENT_CREDENTIALS", label: "OAuth2 client credentials" },
  { value: "BASIC", label: "Basic auth" },
  { value: "HMAC_WEBHOOK", label: "HMAC-signed webhook" },
  { value: "NONE", label: "None (no auth)" },
];

export interface CredentialField {
  key: string;
  label: string;
  secret?: boolean;
}

/** Which credential inputs each auth type needs (mirrors backend `REQUIRED`). */
export const CREDENTIAL_FIELDS: Record<ExternalAuthType, CredentialField[]> = {
  API_KEY: [{ key: "apiKey", label: "API key", secret: true }],
  JWT_LOGIN: [
    { key: "username", label: "Username" },
    { key: "password", label: "Password", secret: true },
    { key: "accessToken", label: "Access token (optional alternative)", secret: true },
    {
      key: "apiKey",
      label: "API key / bypass key (optional — Aalap x-bypass key)",
      secret: true,
    },
    {
      key: "webhookSecret",
      label: "Webhook secret (optional — Aalap X-Webhook-Secret)",
      secret: true,
    },
  ],
  OAUTH2_CLIENT_CREDENTIALS: [
    { key: "apiSecret", label: "Client secret", secret: true },
    { key: "accessToken", label: "Access token (optional alternative)", secret: true },
  ],
  BASIC: [
    { key: "username", label: "Username" },
    { key: "password", label: "Password", secret: true },
  ],
  HMAC_WEBHOOK: [{ key: "webhookSecret", label: "Webhook signing secret", secret: true }],
  NONE: [],
};

export type ConnectorProfile = "" | "GENERIC" | "AALAP";

export const CONNECTOR_PROFILE_OPTIONS: Array<{ value: ConnectorProfile; label: string }> = [
  { value: "", label: "Default — declarative HTTP endpoints configured below" },
  { value: "AALAP", label: "Aalap — built-in connector (documented Aalap endpoints)" },
];

export const SOURCE_STATUS_META: Record<SourceStatus, { label: string; variant: BadgeVariant }> = {
  DISCONNECTED: { label: "Not tested", variant: "neutral" },
  CONNECTING: { label: "Connecting", variant: "info" },
  CONNECTED: { label: "Connected", variant: "success" },
  AUTH_FAILED: { label: "Auth failed", variant: "destructive" },
  ERROR: { label: "Error", variant: "destructive" },
  DISABLED: { label: "Disabled", variant: "neutral" },
};

export const TEMPLATE_STATUS_META: Record<TemplateStatus, { label: string; variant: BadgeVariant }> = {
  DRAFT: { label: "Draft", variant: "neutral" },
  CONFIGURATION_PENDING: { label: "Configuration pending", variant: "warning" },
  VALIDATION_PENDING: { label: "Validation pending", variant: "warning" },
  APPROVAL_PENDING: { label: "Approval pending", variant: "warning" },
  APPROVED: { label: "Approved", variant: "info" },
  ACTIVE: { label: "Active", variant: "success" },
  PAUSED: { label: "Paused", variant: "warning" },
  DISABLED: { label: "Disabled", variant: "neutral" },
  ARCHIVED: { label: "Archived", variant: "neutral" },
};

export const CREATION_MODE_META: Record<
  CreationMode,
  { label: string; short: string; variant: BadgeVariant; description: string }
> = {
  EXTERNAL_SOURCE: {
    label: "External Source",
    short: "External",
    variant: "info",
    description: "Provider signal → saved rule template → instance",
  },
  MANUAL: {
    label: "Manual Builder",
    short: "Manual",
    variant: "neutral",
    description: "Authored in the strategy builder",
  },
  AI_ASSISTED: {
    label: "AI Assisted",
    short: "AI",
    variant: "accent",
    description: "Conversational builder, approved before save",
  },
};

export function formatInr(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDecimal(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return String(value);
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
}

export function formatWhen(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ---- Risk configuration form model ----

export interface RiskFormValues {
  name: string;
  description: string;
  overallStopLoss: string;
  overallTarget: string;
  legStopLoss: string;
  legTarget: string;
  trailingStopLoss: string;
  quantityMultiplier: string;
  capitalAllocation: string;
  maxDailyLoss: string;
  maxOpenPositions: string;
  maxCapital: string;
  maxLots: string;
  maxQuantityPerLeg: string;
  allowedInstruments: string;
  instanceIdPrefix: string;
  defaultOrderType: string;
  defaultStopLoss: string;
  defaultTarget: string;
  executionTransport: string;
  extraJson: string;
}

const NUMERIC_KEYS = [
  "overallStopLoss",
  "overallTarget",
  "legStopLoss",
  "legTarget",
  "trailingStopLoss",
  "quantityMultiplier",
  "capitalAllocation",
  "maxDailyLoss",
  "maxOpenPositions",
  "maxCapital",
  "maxLots",
  "maxQuantityPerLeg",
] as const;

type NumericKey = (typeof NUMERIC_KEYS)[number];

const KNOWN_KEYS = new Set<string>([
  ...NUMERIC_KEYS,
  "allowedInstruments",
  "instanceIdPrefix",
  "executionPolicy",
]);

export const EMPTY_RISK_FORM: RiskFormValues = {
  name: "",
  description: "",
  overallStopLoss: "",
  overallTarget: "",
  legStopLoss: "",
  legTarget: "",
  trailingStopLoss: "",
  quantityMultiplier: "",
  capitalAllocation: "",
  maxDailyLoss: "",
  maxOpenPositions: "",
  maxCapital: "",
  maxLots: "",
  maxQuantityPerLeg: "",
  allowedInstruments: "",
  instanceIdPrefix: "",
  defaultOrderType: "",
  defaultStopLoss: "",
  defaultTarget: "",
  executionTransport: "",
  extraJson: "",
};

function numberToInput(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "";
}

/** Splits a stored riskConfig into editable fields plus the remaining JSON keys. */
export function riskConfigToForm(
  riskConfig: RiskConfig | null | undefined,
  meta: { name?: string; description?: string | null } = {},
): RiskFormValues {
  const config = riskConfig ?? {};
  const form: RiskFormValues = {
    ...EMPTY_RISK_FORM,
    name: meta.name ?? "",
    description: meta.description ?? "",
  };

  for (const key of NUMERIC_KEYS) {
    (form as unknown as Record<string, string>)[key] = numberToInput(config[key]);
  }

  form.allowedInstruments = Array.isArray(config.allowedInstruments)
    ? config.allowedInstruments.join(", ")
    : "";
  form.instanceIdPrefix =
    typeof config.instanceIdPrefix === "string" ? config.instanceIdPrefix : "";
  const policy = config.executionPolicy;
  const policyOrderType =
    policy && typeof policy === "object" && !Array.isArray(policy)
      ? (policy as Record<string, unknown>).defaultOrderType
      : undefined;
  form.defaultOrderType =
    typeof policyOrderType === "string" ? policyOrderType.trim().toUpperCase() : "";
  const policyRecord =
    policy && typeof policy === "object" && !Array.isArray(policy)
      ? (policy as Record<string, unknown>)
      : {};
  form.defaultStopLoss = numberToInput(policyRecord.stopLoss);
  form.defaultTarget = numberToInput(policyRecord.target);
  const policyTransport =
    typeof policyRecord.transport === "string"
      ? policyRecord.transport.trim().toUpperCase()
      : "";
  form.executionTransport =
    policyTransport === "VEGA" || policyTransport === "VEGA_TALKSTRATEGY"
      ? "VEGA_TALKSTRATEGY"
      : policyTransport === "KA" || policyTransport === "KUBER_ALPHA" || policyTransport === "KUBERALPHA"
        ? "KUBER_ALPHA"
        : "";

  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(config)) {
    if (!KNOWN_KEYS.has(key)) extra[key] = value;
  }
  form.extraJson = Object.keys(extra).length > 0 ? JSON.stringify(extra, null, 2) : "";

  return form;
}

export interface RiskFormResult {
  ok: boolean;
  errors: string[];
  riskConfig?: RiskConfig;
}

/**
 * Converts the form to the canonical riskConfig. Mirrors `validateRiskConfig`
 * on the backend: positive numbers, at least one control among overall stop
 * loss / overall target / max daily loss / max capital, JSON extension must parse.
 */
export function riskFormToConfig(values: RiskFormValues): RiskFormResult {
  const errors: string[] = [];
  const config: RiskConfig = {};

  for (const key of NUMERIC_KEYS) {
    const raw = (values as unknown as Record<string, string>)[key]?.trim() ?? "";
    if (raw === "") continue;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      errors.push(`${labelForRiskKey(key)} must be a positive number`);
      continue;
    }
    if (key === "maxOpenPositions" && !Number.isInteger(parsed)) {
      errors.push("Max open positions must be a whole number");
      continue;
    }
    config[key] = parsed;
  }

  const instruments = values.allowedInstruments
    .split(",")
    .map((item) => item.trim().toUpperCase())
    .filter(Boolean);
  if (instruments.length > 0) config.allowedInstruments = instruments;

  if (values.instanceIdPrefix.trim()) {
    const prefix = values.instanceIdPrefix.trim().toUpperCase();
    if (prefix.length > 6) errors.push("Instance ID prefix must be at most 6 characters");
    else config.instanceIdPrefix = prefix;
  }

  const executionPolicy: NonNullable<RiskConfig["executionPolicy"]> = {};
  const defaultOrderType = values.defaultOrderType.trim().toUpperCase();
  if (defaultOrderType) {
    if (defaultOrderType === "MARKET" || defaultOrderType === "LIMIT") {
      executionPolicy.defaultOrderType = defaultOrderType;
    } else {
      errors.push("Default order type must be MARKET or LIMIT");
    }
  }
  for (const [field, key, label] of [
    ["defaultStopLoss", "stopLoss", "Default stop loss"],
    ["defaultTarget", "target", "Default target"],
  ] as const) {
    const raw = (values[field] ?? "").trim();
    if (!raw) continue;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      errors.push(`${label} must be a positive number`);
    } else {
      executionPolicy[key] = parsed;
    }
  }
  const transport = (values.executionTransport ?? "").trim().toUpperCase();
  if (transport) {
    if (transport === "VEGA_TALKSTRATEGY" || transport === "KUBER_ALPHA") {
      executionPolicy.transport = transport;
    } else {
      errors.push("Execution transport must be VEGA_TALKSTRATEGY or KUBER_ALPHA");
    }
  }
  if (Object.keys(executionPolicy).length > 0) {
    config.executionPolicy = executionPolicy;
  }

  if (values.extraJson.trim()) {
    try {
      const parsed = JSON.parse(values.extraJson);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        errors.push("Additional rules must be a JSON object");
      } else {
        for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
          if (value === undefined || value === null) continue;
          config[key] = value;
        }
      }
    } catch {
      errors.push("Additional rules is not valid JSON");
    }
  }

  const hasControl = ["overallStopLoss", "overallTarget", "maxDailyLoss", "maxCapital"].some(
    (key) => typeof config[key] === "number" && (config[key] as number) > 0,
  );
  if (!hasControl) {
    errors.push(
      "At least one risk control is required: overall stop loss, overall target, max daily loss or max capital",
    );
  }

  return errors.length === 0 ? { ok: true, errors, riskConfig: config } : { ok: false, errors };
}

export function labelForRiskKey(key: string): string {
  const labels: Record<string, string> = {
    overallStopLoss: "Overall stop loss",
    overallTarget: "Overall target",
    legStopLoss: "Leg stop loss",
    legTarget: "Leg target",
    trailingStopLoss: "Trailing stop loss",
    quantityMultiplier: "Quantity multiplier",
    capitalAllocation: "Capital allocation",
    maxDailyLoss: "Max daily loss",
    maxOpenPositions: "Max open positions",
    maxCapital: "Max capital",
    maxLots: "Max lots per leg",
    maxQuantityPerLeg: "Max quantity per leg",
    allowedInstruments: "Allowed instruments",
    instanceIdPrefix: "Instance ID prefix",
  };
  return labels[key] ?? key;
}

/** One-line summary for list rows; never invents a value that is not configured. */
export function describeRiskConfig(riskConfig: RiskConfig | null | undefined): string {
  if (!riskConfig) return "No rules configured";
  const parts: string[] = [];
  if (typeof riskConfig.overallStopLoss === "number") {
    parts.push(`SL ${formatInr(riskConfig.overallStopLoss)}`);
  }
  if (typeof riskConfig.overallTarget === "number") {
    parts.push(`Target ${formatInr(riskConfig.overallTarget)}`);
  }
  if (typeof riskConfig.trailingStopLoss === "number") {
    parts.push(`Trail ${formatInr(riskConfig.trailingStopLoss)}`);
  }
  if (typeof riskConfig.maxDailyLoss === "number") {
    parts.push(`Daily loss ${formatInr(riskConfig.maxDailyLoss)}`);
  }
  if (typeof riskConfig.maxCapital === "number") {
    parts.push(`Max capital ${formatInr(riskConfig.maxCapital)}`);
  }
  if (typeof riskConfig.maxLots === "number") parts.push(`Max lots ${riskConfig.maxLots}`);
  if (typeof riskConfig.maxOpenPositions === "number") {
    parts.push(`Max open ${riskConfig.maxOpenPositions}`);
  }
  if (Array.isArray(riskConfig.allowedInstruments) && riskConfig.allowedInstruments.length > 0) {
    parts.push(`Instruments: ${riskConfig.allowedInstruments.join(", ")}`);
  }
  const policy = riskConfig.executionPolicy;
  if (policy && typeof policy === "object" && !Array.isArray(policy)) {
    const dot = (policy as Record<string, unknown>).defaultOrderType;
    const normalized = typeof dot === "string" ? dot.trim().toUpperCase() : "";
    if (normalized === "MARKET" || normalized === "LIMIT") {
      parts.push(`Default ${normalized} order`);
    }
    const sl = (policy as Record<string, unknown>).stopLoss;
    const tgt = (policy as Record<string, unknown>).target;
    if (typeof sl === "number" && sl > 0) parts.push(`Default SL ${sl}`);
    if (typeof tgt === "number" && tgt > 0) parts.push(`Default target ${tgt}`);
    const tr = (policy as Record<string, unknown>).transport;
    if (typeof tr === "string" && tr) parts.push(`Transport ${tr}`);
  }
  return parts.length > 0 ? parts.join(" · ") : "No limits set";
}

// ---- Provider settings form model ----

export interface SourceSettingsForm {
  providerProfile: ConnectorProfile;
  testPath: string;
  strategiesPath: string;
  strategiesItemsPath: string;
  authPath: string;
  catalogComplete: boolean;
  timeoutMs: string;
  advancedJson: string;
  /** @internal original endpoint objects preserved so method/extra fields survive edits. */
  _existingEndpoints?: NonNullable<ProviderSettings["endpoints"]>;
}

export const EMPTY_SETTINGS_FORM: SourceSettingsForm = {
  providerProfile: "",
  testPath: "",
  strategiesPath: "",
  strategiesItemsPath: "",
  authPath: "",
  catalogComplete: false,
  timeoutMs: "",
  advancedJson: "",
};

function cloneEndpoints(
  endpoints: ProviderSettings["endpoints"] | undefined,
): NonNullable<ProviderSettings["endpoints"]> {
  if (!endpoints || typeof endpoints !== "object") return {};
  const copy: NonNullable<ProviderSettings["endpoints"]> = {};
  for (const key of ["auth", "test", "listStrategies", "listSignals"] as const) {
    const endpoint = endpoints[key];
    if (endpoint && typeof endpoint === "object") {
      copy[key] = { ...(endpoint as Record<string, unknown>) } as any;
    }
  }
  return copy;
}

const KNOWN_SETTINGS_KEYS = new Set([
  "endpoints",
  "catalogComplete",
  "timeoutMs",
  "providerProfile",
]);

export function settingsToForm(settings: ProviderSettings | null | undefined): SourceSettingsForm {
  const s = settings ?? {};
  const endpoints = s.endpoints ?? {};
  const advanced: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(s)) {
    if (!KNOWN_SETTINGS_KEYS.has(key)) advanced[key] = value;
  }

  return {
    providerProfile: s.providerProfile === "AALAP" || s.providerProfile === "GENERIC" ? s.providerProfile : "",
    testPath: endpoints.test?.path ?? "",
    strategiesPath: endpoints.listStrategies?.path ?? "",
    strategiesItemsPath: endpoints.listStrategies?.itemsPath ?? "",
    authPath: endpoints.auth?.path ?? "",
    catalogComplete: s.catalogComplete === true,
    timeoutMs: typeof s.timeoutMs === "number" ? String(s.timeoutMs) : "",
    advancedJson: Object.keys(advanced).length > 0 ? JSON.stringify(advanced, null, 2) : "",
    _existingEndpoints: cloneEndpoints(endpoints),
  };
}

export interface SettingsFormResult {
  ok: boolean;
  errors: string[];
  settings?: ProviderSettings;
}

/**
 * Builds the non-secret settings document. Endpoint paths are only written
 * when supplied — an empty field must not produce `path: ""`, which the
 * backend rejects.
 */
export function settingsFormToPayload(form: SourceSettingsForm): SettingsFormResult {
  const errors: string[] = [];
  let extra: Record<string, unknown> = {};

  if (form.advancedJson.trim()) {
    try {
      const parsed = JSON.parse(form.advancedJson);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        errors.push("Advanced settings must be a JSON object");
      } else {
        extra = parsed as Record<string, unknown>;
      }
    } catch {
      errors.push("Advanced settings is not valid JSON");
    }
  }

  const settings: ProviderSettings = { ...(extra as ProviderSettings) };

  // Only written when chosen: an empty profile leaves the setting out entirely.
  if (form.providerProfile === "AALAP" || form.providerProfile === "GENERIC") {
    settings.providerProfile = form.providerProfile;
  }

  if (form.timeoutMs.trim()) {
    const timeout = Number(form.timeoutMs);
    if (!Number.isFinite(timeout) || timeout < 1000 || timeout > 60000) {
      errors.push("Timeout must be between 1000 and 60000 ms");
    } else {
      settings.timeoutMs = timeout;
    }
  }

  // Start from the preserved original endpoints (which may contain `method`
  // and other provider-specific fields) merged over any endpoints supplied in
  // advanced JSON, then apply only the edited path/itemsPath fields.
  const extraEndpoints = (extra as ProviderSettings).endpoints;
  const endpoints: NonNullable<ProviderSettings["endpoints"]> = {
    ...cloneEndpoints(extraEndpoints),
    ...cloneEndpoints(form._existingEndpoints ?? extraEndpoints),
  };

  const applyEndpoint = (
    key: keyof NonNullable<ProviderSettings["endpoints"]>,
    pathValue: string,
    itemsValue?: string,
  ) => {
    const path = pathValue.trim();
    const existing = endpoints[key];
    if (!path) {
      // Clearing the path removes the endpoint, but never silently mutate
      // other endpoint objects; preserved siblings keep their method/extras.
      delete endpoints[key];
      return;
    }
    const next: Record<string, unknown> = { ...(existing as Record<string, unknown> | undefined), path };
    if (itemsValue !== undefined) {
      const itemsPath = itemsValue.trim();
      if (itemsPath) next.itemsPath = itemsPath;
      else delete next.itemsPath;
    }
    endpoints[key] = next as any;
  };

  applyEndpoint("test", form.testPath);
  applyEndpoint("listStrategies", form.strategiesPath, form.strategiesItemsPath);
  // Runtime signal polling was retired in Stage 2; any legacy listSignals
  // endpoint preserved in existing settings stays untouched via _existingEndpoints.
  applyEndpoint("auth", form.authPath);

  if (Object.keys(endpoints).length > 0) settings.endpoints = endpoints;
  if (form.catalogComplete) settings.catalogComplete = true;

  return errors.length === 0 ? { ok: true, errors, settings } : { ok: false, errors };
}

/** Parses a comma-separated instrument list typed by the user. */
export function parseInstrumentList(raw: string): string[] {
  return raw
    .split(",")
    .map((item) => item.trim().toUpperCase())
    .filter(Boolean);
}

/** Stable JSON used to decide whether a manual template needs a new version. */
export function stableStringify(value: unknown): string {
  const normalise = (input: unknown): unknown => {
    if (input === null || input === undefined) return null;
    if (Array.isArray(input)) return input.map(normalise);
    if (typeof input === "object") {
      const record = input as Record<string, unknown>;
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(record).sort()) {
        if (record[key] === undefined) continue;
        sorted[key] = normalise(record[key]);
      }
      return sorted;
    }
    return input;
  };
  return JSON.stringify(normalise(value));
}
