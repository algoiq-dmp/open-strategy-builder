"use client";

import React, { useState, useCallback } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AnimatedPage } from "@/components/ui/animated-page";
import { Card, Button, Badge } from "@/components/ui";
import { importFromZip } from "@/lib/strategy-package/import";
import type { ImportResult } from "@/lib/strategy-package/import";
import { Upload, FileText, AlertCircle, CheckCircle, Eye } from "lucide-react";
import { PageHeader } from "@/components/layout";

type PageState = "idle" | "importing" | "preview" | "error";

export default function ImportPage() {
  const [state, setState] = useState<PageState>("idle");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const handleFile = useCallback(async (file: File) => {
    if (!file.name.endsWith(".zip")) {
      setError("Please select a .zip file");
      setState("error");
      return;
    }
    setState("importing");
    try {
      const res = await importFromZip(file);
      if (res.success) {
        setResult(res);
        setState("preview");
      } else {
        setError(res.errors.join(", ") || "Import failed");
        setState("error");
      }
    } catch (err: any) {
      setError(err.message);
      setState("error");
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  return (
    <AppShell>
      <AnimatedPage>
        <div className="space-y-6">
          <div>
            <PageHeader helpTopic="builder-import" title="Import Package" subtitle="Import a strategy from a ZIP package file" className="pb-0" />
          </div>

          <Card
            className={`p-12 text-center border-2 border-dashed transition-colors cursor-pointer ${dragOver ? "border-primary bg-primary/5" : "border-muted-foreground/30"}`}
            onDragOver={(e: React.DragEvent) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => document.getElementById("file-input")?.click()}
          >
            <input
              id="file-input"
              type="file"
              accept=".zip"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
            />
            {state === "importing" ? (
              <>
                <FileText className="h-12 w-12 mx-auto text-muted-foreground animate-pulse" />
                <p className="mt-4 font-medium">Importing package...</p>
              </>
            ) : (
              <>
                <Upload className="h-12 w-12 mx-auto text-muted-foreground" />
                <p className="mt-4 font-medium">Drop your strategy ZIP here, or click to browse</p>
                <p className="text-sm text-muted-foreground mt-2">Supports .zip files exported from the Strategy Builder</p>
              </>
            )}
          </Card>

          {state === "error" && (
            <Card className="p-4 border-destructive/50">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-destructive">Import Failed</p>
                  <p className="text-sm text-muted-foreground mt-1">{error}</p>
                </div>
              </div>
            </Card>
          )}

          {state === "preview" && result && (
            <PreviewPanel result={result} onReset={() => setState("idle")} />
          )}
        </div>
      </AnimatedPage>
    </AppShell>
  );
}

function PreviewPanel({ result, onReset }: { result: ImportResult; onReset: () => void }) {
  const files = result.files || [];
  const mdFiles = files.filter((f) => f.type === "markdown");
  const jsonFiles = files.filter((f) => f.type === "json");

  return (
    <div className="space-y-4">
      <Card className="p-6 border-market-bullish/50">
        <div className="flex items-center gap-3">
          <CheckCircle className="h-6 w-6 text-market-bullish" />
          <div>
            <h2 className="font-semibold">Import Successful</h2>
            <p className="text-sm text-muted-foreground">
              {result.strategy?.info?.name || "Unnamed Strategy"} &mdash; {files.length} files found
            </p>
          </div>
        </div>
        {result.warnings.length > 0 && (
          <div className="mt-3 space-y-1">
            {result.warnings.map((w, i) => (
              <p key={i} className="text-xs text-accent flex items-center gap-1">
                <AlertCircle className="h-3 w-3" /> {w}
              </p>
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-4">
          <h3 className="font-medium mb-2">Markdown Documents ({mdFiles.length})</h3>
          <div className="space-y-1">
            {mdFiles.map((f, i) => (
              <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{f.filename}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-4">
          <h3 className="font-medium mb-2">JSON Configs ({jsonFiles.length})</h3>
          <div className="space-y-1">
            {jsonFiles.map((f, i) => (
              <div key={i} className="flex items-center gap-2 text-sm text-muted-foreground">
                <Eye className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{f.filename}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="flex gap-3">
        <Button onClick={() => {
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
        }}>
          Download Strategy JSON
        </Button>
        <Button variant="outline" onClick={onReset}>Import Another</Button>
      </div>
    </div>
  );
}
