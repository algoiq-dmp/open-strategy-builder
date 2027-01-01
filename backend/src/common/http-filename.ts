/**
 * Sprint 6: safe download filename sanitization. Strips path separators,
 * quotes, CR/LF and control characters so a strategy/report/engine name can
 * never inject HTTP response headers or escape the intended file name.
 */
export function sanitizeDownloadFilename(input: unknown, fallback = 'download'): string {
  let name = String(input ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]+/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/["'`<>|:*?]+/g, '')
    .trim();
  name = name
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+/, '')
    .replace(/[._]+$/, '');
  if (!name || name === '.' || name === '..') name = fallback;
  return name.slice(0, 180);
}

export function contentDispositionAttachment(input: unknown, fallback = 'download'): string {
  return `attachment; filename="${sanitizeDownloadFilename(input, fallback)}"`;
}
