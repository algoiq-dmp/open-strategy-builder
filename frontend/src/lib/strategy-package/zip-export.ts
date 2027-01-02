import { StrategyPackage, ExportOptions, StrategyPackageFile } from "./types";
import { sanitizeDownloadFilename } from "@/lib/download-filename";

export async function downloadStrategyPackage(
  pkg: StrategyPackage,
  options: ExportOptions = { includeMarkdown: true, includeJSON: true }
): Promise<void> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();

  const folderName = sanitizeDownloadFilename(
    pkg.strategyName.replace(/\s+/g, "-").toLowerCase(),
    "strategy",
  );
  const folder = zip.folder(folderName);
  if (!folder) return;

  for (const file of pkg.files) {
    const safeFile = file.filename.startsWith("assets/")
      ? `assets/${sanitizeDownloadFilename(file.filename.slice("assets/".length), "file")}`
      : sanitizeDownloadFilename(file.filename, "file");
    if (options.includeKnowledgeBase && file.filename.endsWith("KnowledgeBase.md")) {
      folder.file(safeFile, file.content);
      continue;
    }
    if (file.type === "markdown" && options.includeMarkdown) {
      if (file.filename.endsWith("KnowledgeBase.md")) continue;
      folder.file(safeFile, file.content);
    } else if (file.type === "text" && file.category === "visual" && options.includeMarkdown) {
      folder.file(safeFile, file.content);
    } else if (file.type === "json" && options.includeJSON) {
      folder.file(safeFile, file.content);
    }
  }

  const suffix = getExportSuffix(options);
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = sanitizeDownloadFilename(
    `${folderName}-v${pkg.version.replace(/\./g, "-")}${suffix}.zip`,
    "strategy-package.zip",
  );
  a.click();
  URL.revokeObjectURL(url);
}

function getExportSuffix(options: ExportOptions): string {
  if (options.includeKnowledgeBase) return "-knowledge-base";
  if (options.includeMarkdown && !options.includeJSON) return "-docs-only";
  if (!options.includeMarkdown && options.includeJSON) return "-json-only";
  return "";
}

export function downloadIndividualFile(file: StrategyPackageFile): void {
  const blob =
    file.type === "json"
      ? new Blob([file.content], { type: "application/json" })
      : new Blob([file.content], { type: "text/markdown" });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = sanitizeDownloadFilename(file.filename, "strategy-file");
  a.click();
  URL.revokeObjectURL(url);
}
