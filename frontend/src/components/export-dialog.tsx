"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui";
import { strategyPackageGenerator } from "@/lib/strategy-package";
import { downloadStrategyPackage } from "@/lib/strategy-package/zip-export";
import type { Strategy } from "@/types";
import { Download } from "lucide-react";

interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  strategy: Strategy | null;
  multiple?: Strategy[];
}

export function ExportDialog({ open, onOpenChange, strategy, multiple }: ExportDialogProps) {
  const [includeMarkdown, setIncludeMarkdown] = useState(true);
  const [includeJSON, setIncludeJSON] = useState(true);
  const [includeKnowledgeBase, setIncludeKnowledgeBase] = useState(false);
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    if (!strategy) return;
    setExporting(true);
    try {
      const pkg = strategyPackageGenerator.generate(strategy);
      await downloadStrategyPackage(pkg, {
        includeMarkdown,
        includeJSON,
        includeKnowledgeBase,
        compress: true,
      });
    } catch (err: any) {
      console.error("Export failed:", err);
    } finally {
      setExporting(false);
    }
  };

  const handleExportMultiple = async () => {
    if (!multiple || multiple.length === 0) return;
    setExporting(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      for (const s of multiple) {
        const pkg = strategyPackageGenerator.generate(s);
        for (const f of pkg.files) {
          zip.file(`${pkg.strategyName}/${f.filename}`, f.content);
        }
      }
      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `strategies-export-${Date.now()}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      console.error("Multi-export failed:", err);
    } finally {
      setExporting(false);
    }
  };

  const name = strategy?.info?.name || (multiple ? `${multiple.length} strategies` : "Unnamed");

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/50" onClick={() => onOpenChange(false)} />
      <div className="fixed left-[50%] top-[50%] z-50 translate-x-[-50%] translate-y-[-50%] w-full max-w-md 2xl:max-w-lg rounded-lg border bg-background p-6 shadow-lg">
        <h2 className="text-lg font-semibold">Export Strategy Package</h2>
        <p className="text-sm text-muted-foreground mt-1">{name}</p>

        <div className="mt-4 space-y-3">
          <label className="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" checked={includeMarkdown} onChange={() => setIncludeMarkdown(!includeMarkdown)} className="h-4 w-4" />
            <div>
              <p className="font-medium text-sm">Markdown Documents</p>
              <p className="text-xs text-muted-foreground">Strategy doc, leg builder, risk rules, etc.</p>
            </div>
          </label>
          <label className="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" checked={includeJSON} onChange={() => setIncludeJSON(!includeJSON)} className="h-4 w-4" />
            <div>
              <p className="font-medium text-sm">JSON Configurations</p>
              <p className="text-xs text-muted-foreground">Strategy, metadata, and DNA files</p>
            </div>
          </label>
          <label className="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" checked={includeKnowledgeBase} onChange={() => setIncludeKnowledgeBase(!includeKnowledgeBase)} className="h-4 w-4" />
            <div>
              <p className="font-medium text-sm">Knowledge Base</p>
              <p className="text-xs text-muted-foreground">Append knowledge base context</p>
            </div>
          </label>
        </div>

        <div className="mt-6 flex gap-3 justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={multiple ? handleExportMultiple : handleExport} disabled={exporting}>
            <Download className="mr-2 h-4 w-4" />
            {exporting ? "Exporting..." : `Export${multiple ? ` All (${multiple.length})` : ""}`}
          </Button>
        </div>
      </div>
    </>
  );
}
