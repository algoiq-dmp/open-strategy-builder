"use client";

import React, { useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { AnimatedPage } from "@/components/ui/animated-page";
import { Card, Button, Badge } from "@/components/ui";
import { importFromZip } from "@/lib/strategy-package/import";
import type { ImportResult } from "@/lib/strategy-package/import";
import { useStrategyStore } from "@/stores/strategy-store";
import type { Strategy } from "@/types";
import { Upload, FileText, AlertCircle, CheckCircle, Eye, FolderOpen, LayoutGrid, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/layout";

type PageState = "idle" | "importing" | "preview" | "error";

const STEPS = [
  { key: "choose", label: "Choose ZIP", description: "Drop or browse a package exported from Strategy Builder" },
  { key: "validate", label: "Validate", description: "Read package files and check structure" },
  { key: "review", label: "Review", description: "Inspect documents and configs before loading" },
] as const;

export default function ImportPage() {
  const router = useRouter();
  const loadStrategy = useStrategyStore((s) => s.loadStrategy);
  const [state, setState] = useState<PageState>("idle");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const activeStep = state === "idle" || state === "error" ? 0 : state === "importing" ? 1 : 2;

  const handleFile = useCallback(async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".zip")) {
      setError("Please select a .zip file exported from Strategy Builder.");
      setState("error");
      return;
    }
    setState("importing");
    setError("");
    try {
      const res = await importFromZip(file);
      if (res.success) {
        setResult(res);
        setState("preview");
      } else {
        setError(res.errors.join(" · ") || "The ZIP could not be imported.");
        setState("error");
      }
    } catch (err: any) {
      setError(err?.message || "Could not read the ZIP file.");
      setState("error");
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) void handleFile(file);
  }, [handleFile]);

  const reset = () => {
    setState("idle");
    setResult(null);
    setError("");
  };

  const openInBuilder = (strategy?: Partial<Strategy>) => {
    if (!strategy) return;
    // Explicit user action: load the imported package into the Builder as an
    // unsaved draft. Nothing is persisted until Save draft is clicked there.
    loadStrategy(strategy as Strategy, { markSaved: false });
    router.push("/builder");
  };

  return (
    <AppShell>
      <AnimatedPage>
        <div className="space-y-5">
          <PageHeader
            helpTopic="builder-import"
            title="Import Package"
            subtitle="Import a strategy from a ZIP package. Importing loads the package into your browser only — nothing is saved to the Strategy Bank until you click Save draft in the Builder, and it never activates a strategy or sends orders."
            meta={<span>Accepted: .zip packages exported from Strategy Builder</span>}
          />

          <ol className="grid gap-2 sm:grid-cols-3" aria-label="Import steps">
            {STEPS.map((step, index) => {
              const active = index === activeStep;
              const done = index < activeStep;
              return (
                <li
                  key={step.key}
                  data-testid={`import-step-${step.key}`}
                  aria-current={active ? "step" : undefined}
                  className={`rounded-lg border p-3 ${
                    active
                      ? "border-primary/40 bg-primary/10"
                      : done
                        ? "border-market-bullish/30 bg-market-bullish/5"
                        : "border-border/60 bg-card"
                  }`}
                >
                  <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-meta ${
                        done
                          ? "bg-market-bullish/20 text-market-bullish"
                          : active
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {done ? "✓" : index + 1}
                    </span>
                    {step.label}
                  </p>
                  <p className="mt-1 text-meta text-muted-foreground">{step.description}</p>
                </li>
              );
            })}
          </ol>

          {state !== "preview" ? (
            <Card
              role="button"
              tabIndex={0}
              aria-label="Choose or drop a strategy ZIP package"
              data-testid="import-dropzone"
              className={`cursor-pointer border-2 border-dashed p-10 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                dragOver ? "border-primary bg-primary/5" : "border-muted-foreground/30 hover:border-primary/50"
              }`}
              onDragOver={(e: React.DragEvent) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => document.getElementById("file-input")?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  document.getElementById("file-input")?.click();
                }
              }}
            >
              <input
                id="file-input"
                type="file"
                accept=".zip"
                aria-label="Strategy package ZIP file"
                className="sr-only"
                disabled={state === "importing"}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                  e.target.value = "";
                }}
              />
              {state === "importing" ? (
                <>
                  <FileText className="mx-auto h-10 w-10 animate-pulse text-primary" aria-hidden="true" />
                  <p className="mt-3 text-sm font-medium text-foreground" role="status">
                    Reading and validating package…
                  </p>
                  <p className="mt-1 text-meta text-muted-foreground">Large packages may take a few seconds.</p>
                </>
              ) : (
                <>
                  <Upload className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden="true" />
                  <p className="mt-3 text-sm font-medium text-foreground">
                    Drop your strategy ZIP here, or use the button below
                  </p>
                  <p className="mt-1 text-meta text-muted-foreground">
                    The package is read in your browser. Nothing is uploaded or activated.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-3"
                    onClick={(e) => {
                      e.stopPropagation();
                      document.getElementById("file-input")?.click();
                    }}
                  >
                    <FolderOpen className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    Browse ZIP
                  </Button>
                  <p className="mt-2 text-meta text-muted-foreground">
                    Need a package? Export one from Builder → Package, or check the{" "}
                    <Link href="/docs" className="text-primary underline underline-offset-2" onClick={(e) => e.stopPropagation()}>
                      package docs
                    </Link>.
                  </p>
                </>
              )}
            </Card>
          ) : null}

          {state === "error" && (
            <Card className="border-destructive/50 p-4" role="alert" data-testid="import-error">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
                  <div>
                    <p className="font-medium text-destructive">Import failed</p>
                    <p className="mt-1 text-sm text-muted-foreground">{error}</p>
                    <p className="mt-1 text-meta text-muted-foreground">
                      Check that the file is a .zip exported from Strategy Builder, then try again or export a fresh package from the Builder.
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    reset();
                    setTimeout(() => document.getElementById("file-input")?.click(), 0);
                  }}
                >
                  <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Try another ZIP
                </Button>
              </div>
            </Card>
          )}

          {state === "preview" && result && (
            <PreviewPanel
              result={result}
              onReset={reset}
              onOpenBuilder={() => openInBuilder(result.strategy)}
            />
          )}
        </div>
      </AnimatedPage>
    </AppShell>
  );
}

function PreviewPanel({
  result,
  onReset,
  onOpenBuilder,
}: {
  result: ImportResult;
  onReset: () => void;
  onOpenBuilder: () => void;
}) {
  const files = result.files || [];
  const mdFiles = files.filter((f) => f.type === "markdown");
  const jsonFiles = files.filter((f) => f.type === "json");
  const warnings = result.warnings || [];
  const strategyName = result.strategy?.info?.name || "Unnamed strategy";

  return (
    <div className="space-y-4" data-testid="import-preview">
      <Card className="border-market-bullish/50 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <CheckCircle className="h-6 w-6 shrink-0 text-market-bullish" aria-hidden="true" />
            <div>
              <h2 className="font-semibold text-foreground">Package validated</h2>
              <p className="text-sm text-muted-foreground">
                {strategyName} — {files.length} file{files.length === 1 ? "" : "s"} found
              </p>
            </div>
          </div>
          <Badge variant={warnings.length > 0 ? "warning" : "success"} size="sm">
            {warnings.length > 0 ? `${warnings.length} warning${warnings.length === 1 ? "" : "s"}` : "No warnings"}
          </Badge>
        </div>
        <div className="mt-3 rounded-md border border-primary/20 bg-primary/5 p-3 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Next step:</span> open the package in the Builder as an unsaved draft, review the steps, then click Save draft. Importing never activates a strategy or sends orders.
        </div>
        {warnings.length > 0 && (
          <ul className="mt-3 space-y-1" aria-label="Import warnings">
            {warnings.map((w, i) => (
              <li key={i} className="flex items-start gap-1.5 text-meta text-accent">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {w}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-4">
          <h3 className="mb-2 text-sm font-semibold text-foreground">Markdown documents ({mdFiles.length})</h3>
          {mdFiles.length === 0 ? (
            <p className="text-meta text-muted-foreground">No markdown documents in this package.</p>
          ) : (
            <div className="space-y-1">
              {mdFiles.map((f, i) => (
                <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                  <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate" title={f.filename}>{f.filename}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card className="p-4">
          <h3 className="mb-2 text-sm font-semibold text-foreground">JSON configs ({jsonFiles.length})</h3>
          {jsonFiles.length === 0 ? (
            <p className="text-meta text-muted-foreground">No JSON configuration files in this package.</p>
          ) : (
            <div className="space-y-1">
              {jsonFiles.map((f, i) => (
                <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate" title={f.filename}>{f.filename}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={onOpenBuilder} disabled={!result.strategy}>
          <FolderOpen className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Open in Builder (unsaved draft)
        </Button>
        <Link
          href="/strategies"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
        >
          <LayoutGrid className="mr-0.5 h-4 w-4" aria-hidden="true" />
          Open Strategy Bank
        </Link>
        <Button
          variant="outline"
          onClick={() => {
            const strategy = result.strategy;
            if (strategy && strategy.info?.name) {
              const blob = new Blob([JSON.stringify(strategy, null, 2)], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `${strategy.info.name.replace(/\s+/g, "-")}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }
          }}
          disabled={!result.strategy}
        >
          Download Strategy JSON
        </Button>
        <Button variant="ghost" onClick={onReset}>
          Import another
        </Button>
      </div>
    </div>
  );
}
