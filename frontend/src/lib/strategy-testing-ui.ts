import { StrategyTestingService, type ReleaseStatus, type TestReportRow } from "@/api/strategy-testing";
import { sanitizeDownloadFilename } from "@/lib/download-filename";

export function releaseBadgeVariant(status: ReleaseStatus | string): "success" | "warning" | "destructive" | "info" | "neutral" {
  if (status === "LIVE_APPROVED") return "success";
  if (status === "PAPER_APPROVED") return "info";
  if (status === "BLOCKED") return "destructive";
  return "warning";
}

export function releaseLabel(status: ReleaseStatus | string): string {
  return String(status || "TESTING").replace(/_/g, " ");
}

export function healthTone(score: number, criticalOverride = false): { label: string; className: string } {
  if (criticalOverride || score < 70) return { label: "Not approved", className: "text-market-bearish" };
  if (score >= 95) return { label: "Excellent", className: "text-market-bullish" };
  if (score >= 85) return { label: "Good", className: "text-market-bullish" };
  return { label: "Needs improvement", className: "text-accent" };
}

export function formatWhen(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export async function triggerReportDownload(report: TestReportRow, fallbackName?: string) {
  const { blob, fileName } = await StrategyTestingService.downloadReport(report.id, fallbackName || report.fileName);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = sanitizeDownloadFilename(fileName, "Strategy_Test_Report.pdf");
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
