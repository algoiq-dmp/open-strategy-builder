"use client";

import React from "react";
import { Card, Badge } from "@/components/ui";
import type { Strategy } from "@/types";
import { strategyPackageGenerator } from "@/lib/strategy-package";
import type { StrategyPackageFile } from "@/lib/strategy-package/types";
import { FileText, Download } from "lucide-react";

interface StrategyDocViewerProps {
  strategy: Strategy;
}

export function StrategyDocViewer({ strategy }: StrategyDocViewerProps) {
  const pkg = React.useMemo(() => strategyPackageGenerator.generate(strategy), [strategy]);
  const mdFiles = pkg.files.filter((f) => f.type === "markdown");
  const jsonFiles = pkg.files.filter((f) => f.type === "json");
  const [selectedFile, setSelectedFile] = React.useState<StrategyPackageFile | null>(mdFiles[0] || null);

  const downloadFile = (file: StrategyPackageFile) => {
    const blob = new Blob([file.content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
      <Card className="lg:col-span-1 p-3 space-y-1">
        <p className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-2">Documents</p>
        <p className="text-xs text-muted-foreground mb-2">Markdown ({mdFiles.length})</p>
        {mdFiles.map((f, i) => (
          <button
            key={i}
            onClick={() => setSelectedFile(f)}
            className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 transition-colors ${selectedFile?.filename === f.filename ? "bg-primary/10 text-primary" : "hover:bg-muted"}`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{f.filename}</span>
          </button>
        ))}
        <p className="text-xs text-muted-foreground mb-2 mt-4">JSON ({jsonFiles.length})</p>
        {jsonFiles.map((f, i) => (
          <button
            key={i}
            onClick={() => setSelectedFile(f)}
            className={`w-full text-left px-3 py-2 rounded-md text-sm flex items-center gap-2 transition-colors ${selectedFile?.filename === f.filename ? "bg-primary/10 text-primary" : "hover:bg-muted"}`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{f.filename}</span>
          </button>
        ))}
      </Card>

      <Card className="lg:col-span-3 p-6">
        {selectedFile ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="font-semibold">{selectedFile.filename}</h2>
                <Badge variant="outline" className="text-xs">{selectedFile.category}</Badge>
              </div>
              <button
                onClick={() => downloadFile(selectedFile)}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label={`Download ${selectedFile.filename}`}
                title="Download file"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="prose prose-sm dark:prose-invert max-w-none">
              {selectedFile.content.split("\n").map((line, i) => {
                if (line.startsWith("# ")) return <h1 key={i} className="text-2xl font-bold mt-6 mb-4">{line.slice(2)}</h1>;
                if (line.startsWith("## ")) return <h2 key={i} className="text-xl font-semibold mt-5 mb-3">{line.slice(3)}</h2>;
                if (line.startsWith("### ")) return <h3 key={i} className="text-lg font-medium mt-4 mb-2">{line.slice(4)}</h3>;
                if (line.startsWith("|")) {
                  const isHeader = i > 0 && line.includes("---");
                  if (isHeader) return null;
                  const cells = line.split("|").filter(Boolean).map((c) => c.trim());
                  const isHeaderRow = i + 1 < selectedFile.content.split("\n").length && selectedFile.content.split("\n")[i + 1]?.includes("---");
                  if (isHeaderRow) {
                    return (
                      <div key={i} className="grid gap-2 py-1" style={{ gridTemplateColumns: `repeat(${cells.length}, 1fr)` }}>
                        {cells.map((c, j) => <span key={j} className="text-xs font-semibold text-muted-foreground">{c}</span>)}
                      </div>
                    );
                  }
                  return (
                    <div key={i} className="grid gap-2 py-1 border-t" style={{ gridTemplateColumns: `repeat(${cells.length}, 1fr)` }}>
                      {cells.map((c, j) => <span key={j} className="text-sm">{c}</span>)}
                    </div>
                  );
                }
                if (line.startsWith("- **") || line.startsWith("- ")) {
                  return <li key={i} className="text-sm text-muted-foreground ml-4 list-disc">{line.replace(/^-\s*\*{0,2}/, "").replace(/\*{0,2}$/, "")}</li>;
                }
                if (line.startsWith("`")) {
                  return <pre key={i} className="p-2 rounded bg-muted text-xs overflow-x-auto mb-2"><code>{line.replace(/`/g, "")}</code></pre>;
                }
                if (line.trim() === "---") return <hr key={i} className="my-4" />;
                if (line.trim() === "") return <div key={i} className="h-2" />;
                return <p key={i} className="text-sm text-muted-foreground leading-relaxed">{line}</p>;
              })}
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">Select a document from the left panel to preview</p>
        )}
      </Card>
    </div>
  );
}
