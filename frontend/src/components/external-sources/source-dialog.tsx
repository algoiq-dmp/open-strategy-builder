"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button, useToast } from "@/components/ui";
import {
  createExternalSource,
  updateExternalSource,
  type ExternalAuthType,
  type ExternalSource,
} from "@/api/external-sources";
import {
  AUTH_TYPE_OPTIONS,
  CONNECTOR_PROFILE_OPTIONS,
  CREDENTIAL_FIELDS,
  EMPTY_SETTINGS_FORM,
  settingsFormToPayload,
  settingsToForm,
  type SourceSettingsForm,
} from "@/lib/external-sources";

interface SourceDialogProps {
  open: boolean;
  /** Present when editing; absent when registering a new provider. */
  source?: ExternalSource | null;
  onClose: () => void;
  onSaved: (source: ExternalSource) => void;
}

const field =
  "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const AUTH_REQUIRED: Record<ExternalAuthType, string[]> = {
  API_KEY: ["apiKey"],
  JWT_LOGIN: ["username", "password"],
  OAUTH2_CLIENT_CREDENTIALS: ["apiSecret"],
  BASIC: ["username", "password"],
  HMAC_WEBHOOK: ["webhookSecret"],
  NONE: [],
};

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Register / edit an external provider connection.
 *
 * Secrets are typed into a create-only credentials section and are sent once to
 * be sealed by the credential vault; they are never displayed back. Editing an
 * existing source covers metadata, endpoints and settings only — rotation has
 * its own dialog.
 */
export function SourceDialog({ open, source, onClose, onSaved }: SourceDialogProps) {
  const { addToast } = useToast();
  const editing = Boolean(source);

  const [name, setName] = useState("");
  const [provider, setProvider] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState("");
  const [authType, setAuthType] = useState<ExternalAuthType>("API_KEY");
  const [clientId, setClientId] = useState("");
  const [username, setUsername] = useState("");
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [settingsForm, setSettingsForm] = useState<SourceSettingsForm>(EMPTY_SETTINGS_FORM);
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setErrors([]);
    if (source) {
      setName(source.name);
      setProvider(source.provider);
      setApiBaseUrl(source.apiBaseUrl);
      setAuthType(source.authType);
      setClientId(source.clientId ?? "");
      setUsername(source.username ?? "");
      setCredentials({});
      setSettingsForm(settingsToForm(source.settings));
      setEnabled(source.isEnabled);
    } else {
      setName("");
      setProvider("");
      setApiBaseUrl("");
      setAuthType("API_KEY");
      setClientId("");
      setUsername("");
      setCredentials({});
      setSettingsForm(EMPTY_SETTINGS_FORM);
      setEnabled(true);
    }
  }, [open, source]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const setSetting = <K extends keyof SourceSettingsForm>(key: K, value: SourceSettingsForm[K]) =>
    setSettingsForm((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    const problems: string[] = [];
    if (!name.trim()) problems.push("Source name is required");
    if (!provider.trim()) problems.push("Provider is required");
    if (!isHttpUrl(apiBaseUrl.trim())) problems.push("API base URL must be an absolute http(s) URL");

    const settingsResult = settingsFormToPayload(settingsForm);
    problems.push(...settingsResult.errors);

    if (!editing) {
      const required = AUTH_REQUIRED[authType];
      const hasToken = Boolean(credentials.accessToken?.trim());
      const tokenSatisfies =
        hasToken && (authType === "JWT_LOGIN" || authType === "OAUTH2_CLIENT_CREDENTIALS");
      const missing = required.filter((key) => !credentials[key]?.trim());
      if (missing.length > 0 && !tokenSatisfies) {
        problems.push(`Missing credential field(s): ${missing.join(", ")}`);
      }
      if (authType === "OAUTH2_CLIENT_CREDENTIALS" && !clientId.trim()) {
        problems.push("OAuth2 client credentials require a client ID");
      }
    }

    if (problems.length > 0) {
      setErrors(problems);
      return;
    }

    setSaving(true);
    setErrors([]);
    try {
      const cleanCredentials: Record<string, string> = {};
      for (const [key, value] of Object.entries(credentials)) {
        if (value.trim()) cleanCredentials[key] = value.trim();
      }

      const saved = editing && source
        ? await updateExternalSource(source.id, {
            name: name.trim(),
            provider: provider.trim().toUpperCase(),
            apiBaseUrl: apiBaseUrl.trim(),
            clientId: clientId.trim() || null,
            username: username.trim() || null,
            settings: settingsResult.settings,
            isEnabled: enabled,
          })
        : await createExternalSource({
            name: name.trim(),
            provider: provider.trim().toUpperCase(),
            apiBaseUrl: apiBaseUrl.trim(),
            authType,
            credentials: cleanCredentials,
            ...(clientId.trim() ? { clientId: clientId.trim() } : {}),
            ...(username.trim() ? { username: username.trim() } : {}),
            settings: settingsResult.settings,
            isEnabled: enabled,
          });

      addToast({
        type: "success",
        title: editing ? "Source updated" : "Source registered",
        message: editing
          ? `${saved.name} was updated.`
          : `${saved.name} was registered. Test the connection before syncing its catalog.`,
      });
      onSaved(saved);
      onClose();
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "Could not save the external source."]);
    } finally {
      setSaving(false);
    }
  };

  const credentialFields = CREDENTIAL_FIELDS[authType] ?? [];

  return (
    <div className="fixed inset-0 z-[var(--z-modal)] flex items-start justify-center overflow-y-auto py-[6vh]">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="source-dialog-title"
        className="relative w-full max-w-2xl rounded-xl border border-border bg-card shadow-2xl 2xl:max-w-3xl"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 id="source-dialog-title" className="text-sm font-semibold text-foreground">
            {editing ? `Edit ${source?.name}` : "Register external source"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto px-4 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="source-name" className="text-sm font-medium text-foreground">
                Source name
              </label>
              <input
                id="source-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aalap Live"
                className={field}
              />
            </div>
            <div>
              <label htmlFor="source-provider" className="text-sm font-medium text-foreground">
                Provider
              </label>
              <input
                id="source-provider"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder="AALAP"
                className={field}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="source-url" className="text-sm font-medium text-foreground">
                API base URL
              </label>
              <input
                id="source-url"
                value={apiBaseUrl}
                onChange={(e) => setApiBaseUrl(e.target.value)}
                placeholder="https://api.provider.example"
                className={field}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Use the exact base URL documented by the provider. Endpoint paths are configured below.
              </p>
            </div>
            <div>
              <label htmlFor="source-auth" className="text-sm font-medium text-foreground">
                Authentication
              </label>
              <select
                id="source-auth"
                value={authType}
                onChange={(e) => {
                  setAuthType(e.target.value as ExternalAuthType);
                  setCredentials({});
                }}
                disabled={editing}
                className={field}
              >
                {AUTH_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {editing && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Authentication type is fixed after registration; rotate credentials separately.
                </p>
              )}
            </div>
            <div>
              <label htmlFor="source-client" className="text-sm font-medium text-foreground">
                Client ID / username {authType === "OAUTH2_CLIENT_CREDENTIALS" ? "" : "(optional)"}
              </label>
              <input
                id="source-client"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder={authType === "OAUTH2_CLIENT_CREDENTIALS" ? "client-id" : "optional"}
                className={field}
              />
            </div>
            <div>
              <label htmlFor="source-username" className="text-sm font-medium text-foreground">
                Login username (optional)
              </label>
              <input
                id="source-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className={field}
              />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-input"
                />
                Source enabled
              </label>
            </div>
          </div>

          {!editing && credentialFields.length > 0 && (
            <div className="rounded-lg border border-border/60 p-3">
              <h3 className="text-base font-semibold text-foreground">Credentials</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Sealed with AES-256-GCM immediately and never returned by the API or written to logs.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {credentialFields.map((f) => (
                  <div key={f.key}>
                    <label htmlFor={`cred-${f.key}`} className="text-sm font-medium text-foreground">
                      {f.label}
                    </label>
                    <input
                      id={`cred-${f.key}`}
                      type={f.secret ? "password" : "text"}
                      autoComplete="off"
                      value={credentials[f.key] ?? ""}
                      onChange={(e) =>
                        setCredentials((prev) => ({ ...prev, [f.key]: e.target.value }))
                      }
                      className={field}
                    />
                  </div>
                ))}
              </div>
              {authType === "HMAC_WEBHOOK" && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Webhook URL: <span className="font-mono">/api/external-sources/&lt;source-id&gt;/webhook</span>{" "}
                  — requests must carry an HMAC-SHA256 signature header over timestamp + raw body.
                </p>
              )}
              {settingsForm.providerProfile === "AALAP" && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Webhook URL: <span className="font-mono">/api/external-sources/&lt;source-id&gt;/webhook</span>{" "}
                  — Aalap posts STRATEGY_ENTRY here. Requests must carry the configured{" "}
                  <span className="font-mono">X-Webhook-Secret</span> header.
                </p>
              )}
            </div>
          )}

          <div className="rounded-lg border border-border/60 p-3">
            <h3 className="text-base font-semibold text-foreground">Connector profile</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              The Aalap profile uses the documented Aalap endpoints, login and STRATEGY_ENTRY webhook
              automatically. Any other provider uses the declarative endpoints below.
            </p>
            <div className="mt-2">
              <label htmlFor="source-profile" className="sr-only">
                Connector profile
              </label>
              <select
                id="source-profile"
                value={settingsForm.providerProfile}
                onChange={(e) =>
                  setSetting("providerProfile", e.target.value as SourceSettingsForm["providerProfile"])
                }
                className={field}
              >
                {CONNECTOR_PROFILE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            {settingsForm.providerProfile === "AALAP" && (
              <p className="mt-2 text-xs text-muted-foreground">
                Use auth type <span className="font-medium">JWT login</span> with your Aalap username and
                password. Enter the internal <span className="font-mono">x-bypass</span> key in the API
                key field and the <span className="font-mono">X-Webhook-Secret</span> in the webhook
                secret field. Leave the endpoint paths below empty to use the documented Aalap
                endpoints.
              </p>
            )}
          </div>

          <div className="rounded-lg border border-border/60 p-3">
            <h3 className="text-base font-semibold text-foreground">Provider endpoints</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {settingsForm.providerProfile === "AALAP"
                ? "Optional overrides only. Leave empty for the documented Aalap endpoints."
                : "Leave a path empty if the provider does not expose it. The app never guesses an endpoint or a response field."}
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ep-test" className="text-sm font-medium text-foreground">
                  Connection test path
                </label>
                <input
                  id="ep-test"
                  value={settingsForm.testPath}
                  onChange={(e) => setSetting("testPath", e.target.value)}
                  placeholder="/health"
                  className={`${field} font-mono text-sm`}
                />
              </div>
              <div>
                <label htmlFor="ep-auth" className="text-sm font-medium text-foreground">
                  Token endpoint path (JWT / OAuth2)
                </label>
                <input
                  id="ep-auth"
                  value={settingsForm.authPath}
                  onChange={(e) => setSetting("authPath", e.target.value)}
                  placeholder="/auth/login"
                  className={`${field} font-mono text-sm`}
                />
              </div>
              <div>
                <label htmlFor="ep-strategies" className="text-sm font-medium text-foreground">
                  Strategy catalog path
                </label>
                <input
                  id="ep-strategies"
                  value={settingsForm.strategiesPath}
                  onChange={(e) => setSetting("strategiesPath", e.target.value)}
                  placeholder="/api/strategies"
                  className={`${field} font-mono text-sm`}
                />
              </div>
              <div>
                <label htmlFor="ep-strategies-items" className="text-sm font-medium text-foreground">
                  Catalog array path (optional)
                </label>
                <input
                  id="ep-strategies-items"
                  value={settingsForm.strategiesItemsPath}
                  onChange={(e) => setSetting("strategiesItemsPath", e.target.value)}
                  placeholder="data.strategies"
                  className={`${field} font-mono text-sm`}
                />
              </div>
              <div>
                <label htmlFor="ep-timeout" className="text-sm font-medium text-foreground">
                  Request timeout (ms)
                </label>
                <input
                  id="ep-timeout"
                  value={settingsForm.timeoutMs}
                  onChange={(e) => setSetting("timeoutMs", e.target.value)}
                  placeholder="15000"
                  inputMode="numeric"
                  className={field}
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={settingsForm.catalogComplete}
                    onChange={(e) => setSetting("catalogComplete", e.target.checked)}
                    className="h-4 w-4 rounded border-input"
                  />
                  Catalog response is complete (retire missing strategies on sync)
                </label>
              </div>
            </div>

            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium text-foreground">
                Advanced: field mappings, webhook and allow-list (JSON)
              </summary>
              <p className="mt-1 text-xs text-muted-foreground">
                Example: <span className="font-mono">{`{"signalMapping":{"externalStrategyId":"strategy.id","externalTradeReferenceId":"tradeRef"},"webhook":{"signatureHeader":"x-signature"}}`}</span>
              </p>
              <textarea
                value={settingsForm.advancedJson}
                onChange={(e) => setSetting("advancedJson", e.target.value)}
                rows={5}
                spellCheck={false}
                placeholder="{}"
                className={`${field} font-mono text-sm`}
              />
            </details>
          </div>

          {errors.length > 0 && (
            <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-2">
              {errors.map((message) => (
                <p key={message} className="text-xs text-destructive">
                  {message}
                </p>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
          <Button size="sm" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Register source"}
          </Button>
        </div>
      </div>
    </div>
  );
}
