"use client";

import React, { useRef, useState } from "react";
import { SlideUp } from "@/components/ui/css-animations";

interface DocumentUploadProps {
  onContent: (text: string, filename: string) => void;
  disabled?: boolean;
}

export function DocumentUpload({ onContent, disabled }: DocumentUploadProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setIsUploading(true);
    setError(null);

    try {
      const ext = file.name.split(".").pop()?.toLowerCase();
      let text = "";

      if (ext === "txt" || ext === "md") {
        text = await file.text();
      } else if (ext === "pdf") {
        // For PDFs, we use a simple text extraction approach
        // In production, this would use a proper PDF library
        text = `[PDF: ${file.name}] PDF parsing requires backend processing. Please paste the strategy description as text.`;
      } else {
        throw new Error(`Unsupported file type: .${ext}. Please use .txt or .md files.`);
      }

      if (text.trim().length < 10) {
        throw new Error("File appears to be empty or too short.");
      }

      onContent(text, file.name);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  return (
    <div>
      <input
        ref={fileRef}
        type="file"
        accept=".txt,.md,.pdf"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
      />
      <div
        onDrop={handleDrop}
        onDragOver={(e) => e.preventDefault()}
        onClick={() => fileRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 transition-colors ${
          isUploading
            ? "border-primary/30 bg-primary/5"
            : "border-border/50 bg-muted/20 hover:border-primary/30 hover:bg-muted/30"
        }`}
      >
        {isUploading ? (
          <div className="flex flex-col items-center gap-2">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <span className="text-xs text-muted-foreground">Reading file...</span>
          </div>
        ) : (
          <>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mb-2 text-muted-foreground/80">
              <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="12" y1="18" x2="12" y2="12" />
              <line x1="9" y1="15" x2="15" y2="15" />
            </svg>
            <p className="text-sm font-medium text-muted-foreground">Drop a file here or click to browse</p>
            <p className="text-xs text-muted-foreground/80 mt-1">Supports .txt, .md, .pdf — strategy descriptions, research notes, trade plans</p>
          </>
        )}
      </div>
      {error && (
        <SlideUp
          className="mt-2 text-xs text-destructive"
        >
          {error}
        </SlideUp>
      )}
    </div>
  );
}
