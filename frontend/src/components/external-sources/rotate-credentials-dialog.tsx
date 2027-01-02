"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button, useToast } from "@/components/ui";
import { rotateSourceCredentials, type ExternalSource } from "@/api/external-sources";
import { CREDENTIAL_FIELDS } from "@/lib/external-sources";

interface RotateCredentialsDialogProps {
  open: boolean;
  source: ExternalSource | null;
  onClose: () => void;
  onRotated: (source: ExternalSource) => void;
}

const field =
  "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const REQUIRED: Record<string, string[]> = {
  API_KEY: ["apiKey"],
  JWT_LOGIN: ["username", "password"],
  OAUTH2_CLIENT_CREDENTIALS: ["apiSecret"],
  BASIC: ["username", "password"],
  HMAC_WEBHOOK: ["webhookSecret"],
  NONE: [],
};

/**
 * Replaces the sealed credential envelope for a source. The previous secret is
 * overwritten in place; nothing is shown back after saving.
 */
export function RotateCredentialsDialog({
  open,
  source,
  onClose,
  onRotated,
}: RotateCredentialsDialogProps) {
  const { addToast } = useToast();
  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setValues({});
    setError(null);
  }, [open, source?.id]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open || !source) return null;

  const fields = CREDENTIAL_FIELDS[source.authType] ?? [];

  const save = async () => {
    const cleaned: Record<string, string> = {};
    for (const [key, value] of Object.entries(values)) {
      if (value.trim()) cleaned[key] = value.trim();
    }

    const required = REQUIRED[source.authType] ?? [];
    const hasToken = Boolean(cleaned.accessToken);
    const tokenSatisfies =
      hasToken &&
      (source.authType === "JWT_LOGIN" || source.authType === "OAUTH2_CLIENT_CREDENTIALS");
    const missing = required.filter((key) => !cleaned[key]);
    if (missing.length > 0 && !tokenSatisfies) {
      setError(`Missing credential field(s): ${missing.join(", ")}`);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const rotated = await rotateSourceCredentials(source.id, cleaned);
      addToast({
        type: "success",
        title: "Credentials rotated",
        message: `${rotated.name} now uses key version ${rotated.credential.keyVersion ?? "?"}. Test the connection again.`,
      });
      onRotated(rotated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rotate the credentials.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[var(--z-modal)] flex items-start justify-center pt-[12vh]">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rotate-credentials-title"
        className="relative w-full max-w-md rounded-xl border border-border bg-card shadow-2xl 2xl:max-w-lg"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 id="rotate-credentials-title" className="text-sm font-semibold text-foreground">
            Rotate credentials — {source.name}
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

        <div className="space-y-3 px-4 py-4">
          <p className="text-xs text-muted-foreground">
            Replaces the sealed credentials for this source (auth type {source.authType}). The
            previous secret cannot be recovered.
          </p>

          {fields.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              This source uses no credentials, so there is nothing to rotate.
            </p>
          ) : (
            fields.map((f) => (
              <div key={f.key}>
                <label htmlFor={`rotate-${f.key}`} className="text-sm font-medium text-foreground">
                  {f.label}
                </label>
                <input
                  id={`rotate-${f.key}`}
                  type={f.secret ? "password" : "text"}
                  autoComplete="off"
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  className={field}
                />
              </div>
            ))
          )}

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
          <Button size="sm" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={saving || fields.length === 0}>
            {saving ? "Rotating…" : "Rotate credentials"}
          </Button>
        </div>
      </div>
    </div>
  );
}
