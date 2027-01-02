"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  useToast,
} from "@/components/ui";
import {
  IntegrationSettingsService,
  type KuberAlphaHandshakeTestResult,
  type KuberAlphaIntegrationStatus,
} from "@/api/integration-settings";
import { formatCompactDateTime } from "@/lib/utils";
import { CheckCircle2, KeyRound, RefreshCw, ShieldCheck, XCircle } from "lucide-react";

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : "Request failed";
}

function HandshakeRow({
  label,
  result,
}: {
  label: string;
  result: { ok: boolean; status: number; latencyMs: number; message: string } | null;
}) {
  if (!result) {
    return (
      <div className="flex items-start justify-between gap-2 rounded-md border border-border/50 bg-muted/20 px-2.5 py-2">
        <span className="text-sm font-medium text-foreground">{label}</span>
        <span className="text-xs text-muted-foreground">Not verified</span>
      </div>
    );
  }
  return (
    <div className="flex items-start justify-between gap-2 rounded-md border border-border/50 bg-muted/20 px-2.5 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="mt-0.5 break-words text-xs leading-4 text-muted-foreground">
          {result.message}
          {result.status ? ` (HTTP ${result.status})` : ""}
          {result.latencyMs ? ` · ${result.latencyMs}ms` : ""}
        </p>
      </div>
      <span
        className={`inline-flex shrink-0 items-center gap-1 text-sm font-medium ${
          result.ok ? "text-market-bullish" : "text-market-bearish"
        }`}
      >
        {result.ok ? (
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {result.ok ? "Verified" : "Failed"}
      </span>
    </div>
  );
}

export function KuberAlphaIntegrationCard() {
  const { addToast } = useToast();
  const [status, setStatus] = useState<KuberAlphaIntegrationStatus | null>(null);
  const [baseUrl, setBaseUrl] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [serviceId, setServiceId] = useState("strategy-factory");
  const [apiKey, setApiKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [handshake, setHandshake] =
    useState<KuberAlphaHandshakeTestResult | null>(null);

  const applyStatus = useCallback((next: KuberAlphaIntegrationStatus) => {
    setStatus(next);
    setBaseUrl(next.baseUrl || "");
    setUsername(next.username || "");
    setServiceId(next.serviceId || "strategy-factory");
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const next = await IntegrationSettingsService.getKuberAlpha();
      applyStatus(next);
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [applyStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const next = await IntegrationSettingsService.saveKuberAlpha({
        baseUrl: baseUrl.trim(),
        username: username.trim(),
        serviceId: serviceId.trim() || "strategy-factory",
        ...(password ? { password } : {}),
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
      });
      applyStatus(next);
      setPassword("");
      setApiKey("");
      addToast({
        type: "success",
        title: "Kuber Alpha integration saved",
        message:
          "Credentials are encrypted on the server. Run the two-way handshake to verify both directions.",
      });
    } catch (error) {
      addToast({
        type: "error",
        title: "Could not save Kuber Alpha integration",
        message: errorMessage(error),
      });
    } finally {
      setSaving(false);
    }
  };

  const testHandshake = async () => {
    setTesting(true);
    try {
      const result = await IntegrationSettingsService.testKuberAlphaHandshake();
      setHandshake(result);
      addToast({
        type: result.ok ? "success" : "warning",
        title: result.ok
          ? "Two-way handshake verified"
          : "Two-way handshake not verified",
        message: result.ok
          ? "Login, Strategy Factory → Kuber Alpha and Kuber Alpha → Strategy Factory all passed."
          : result.error || "Review the handshake details below.",
      });
    } catch (error) {
      addToast({
        type: "error",
        title: "Handshake test failed",
        message: errorMessage(error),
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card className="border border-border/50 bg-[hsl(var(--surface))]">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-1.5 text-base font-semibold">
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          Kuber Alpha Connection &amp; Two-Way Handshake
          {status?.configured ? (
            <Badge variant="success" size="sm">
              Configured
            </Badge>
          ) : status ? (
            <Badge variant="warning" size="sm">
              Incomplete
            </Badge>
          ) : null}
        </CardTitle>
        <CardDescription className="text-xs">
          Server-side credentials for Strategy Factory ↔ Kuber Alpha sync,
          login and signed service handshake
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="h-8 animate-pulse rounded bg-muted/30"
              />
            ))}
          </div>
        ) : loadError ? (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-muted-foreground">
            <p className="font-medium text-destructive">
              Could not load integration settings
            </p>
            <p className="mt-0.5">{loadError}</p>
            <Button
              size="sm"
              variant="outline"
              className="mt-2"
              onClick={() => void load()}
            >
              <RefreshCw className="mr-1.5 h-3 w-3" aria-hidden="true" />
              Retry
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              {status?.hasPassword ? (
                <Badge variant="info" size="sm">
                  Password saved
                </Badge>
              ) : (
                <Badge variant="neutral" size="sm">
                  No password
                </Badge>
              )}
              {status?.hasApiKey ? (
                <Badge variant="info" size="sm">
                  API key saved
                </Badge>
              ) : (
                <Badge variant="neutral" size="sm">
                  No API key
                </Badge>
              )}
              {status?.source === "environment" ? (
                <Badge variant="warning" size="sm">
                  Seeded from environment
                </Badge>
              ) : status?.source === "saved" ? (
                <Badge variant="success" size="sm">
                  Stored encrypted
                </Badge>
              ) : null}
              {status?.updatedAt ? (
                <span className="text-xs text-muted-foreground">
                  Updated {formatCompactDateTime(status.updatedAt)} by{" "}
                  {status.updatedBy || "system"}
                </span>
              ) : null}
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Kuber Alpha Base URL</Label>
                <Input
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder="http://192.168.180.235:5002"
                  className="h-8 text-xs"
                  aria-label="Kuber Alpha base URL"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Kuber Alpha Username</Label>
                <Input
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="admin"
                  className="h-8 text-xs"
                  autoComplete="off"
                  aria-label="Kuber Alpha username"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">
                  Kuber Alpha Password{" "}
                  {status?.hasPassword ? "(saved — leave blank to keep)" : ""}
                </Label>
                <Input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={
                    status?.hasPassword ? "••••••••" : "Kuber Alpha password"
                  }
                  className="h-8 text-xs"
                  autoComplete="new-password"
                  aria-label="Kuber Alpha password"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Service ID</Label>
                <Input
                  value={serviceId}
                  onChange={(event) => setServiceId(event.target.value)}
                  placeholder="strategy-factory"
                  className="h-8 text-xs"
                  aria-label="Service ID"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">
                  Shared API Key / Service HMAC Secret{" "}
                  {status?.hasApiKey ? "(saved — leave blank to keep)" : ""}
                </Label>
                <Input
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder={
                    status?.hasApiKey
                      ? "••••••••••••••••••••••••••••••••"
                      : "Shared API key used in both directions"
                  }
                  className="h-8 text-xs"
                  autoComplete="new-password"
                  aria-label="Shared API key"
                />
                <p className="text-xs leading-4 text-muted-foreground">
                  Used as the HMAC signing key for SF → KA and KA → SF service
                  handshakes. Save the same key in Kuber Alpha Settings →
                  Integration Wizard → Strategy Factory (Algo IQ). Secrets are
                  encrypted at rest and never returned to the browser.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() => void save()}
                disabled={saving || testing}
              >
                {saving ? "Saving…" : "Save securely"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void testHandshake()}
                disabled={testing || saving || !status?.configured}
                title={
                  status?.configured
                    ? undefined
                    : "Save base URL, username, password and API key first"
                }
              >
                {testing ? (
                  <RefreshCw
                    className="mr-1.5 h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <ShieldCheck className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                )}
                {testing ? "Testing handshake…" : "Test two-way handshake"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void load()}
                disabled={loading || saving || testing}
              >
                Refresh
              </Button>
            </div>

            {handshake ? (
              <div className="space-y-2 rounded-lg border border-border/50 bg-muted/10 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-foreground">
                    Handshake verification
                  </p>
                  <Badge
                    variant={handshake.ok ? "success" : "warning"}
                    size="sm"
                  >
                    {handshake.ok ? "Both directions verified" : "Not verified"}
                  </Badge>
                </div>
                <HandshakeRow label="Kuber Alpha login" result={handshake.login} />
                <HandshakeRow
                  label="Strategy Factory → Kuber Alpha (signed request)"
                  result={handshake.sfToKa}
                />
                <HandshakeRow
                  label="Kuber Alpha → Strategy Factory (signed callback)"
                  result={handshake.kaToSf}
                />
                {handshake.error ? (
                  <p className="text-xs text-market-bearish">
                    {handshake.error}
                  </p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  Tested {formatCompactDateTime(handshake.testedAt)} · no
                  strategy was activated and no order was sent.
                </p>
              </div>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
