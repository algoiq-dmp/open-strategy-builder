/**
 * Sprint 6: client-side download filename sanitization/parsing. Mirrors the
 * backend helper so a malicious or malformed Content-Disposition header cannot
 * produce path traversal / control characters in the browser download name.
 */
export function sanitizeDownloadFilename(input: unknown, fallback = "download"): string {
  let name = String(input ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]+/g, "_")
    .replace(/\.{2,}/g, "_")
    .replace(/["'`<>|:*?]+/g, "")
    .trim();
  name = name
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._]+/, "")
    .replace(/[._]+$/, "");
  if (!name || name === "." || name === "..") name = fallback;
  return name.slice(0, 180);
}

export function parseContentDispositionFilename(header: string | null | undefined, fallback = "download"): string {
  const value = String(header || "");
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(value);
  if (star?.[1]) {
    try {
      return sanitizeDownloadFilename(decodeURIComponent(star[1].trim().replace(/^"|"$/g, "")), fallback);
    } catch {
      return sanitizeDownloadFilename(star[1], fallback);
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(value);
  return sanitizeDownloadFilename(plain?.[1], fallback);
}
