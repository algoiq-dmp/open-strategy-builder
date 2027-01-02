import { CertificationMarkdownGenerator, type CertificationPackageData } from "./md-generator";
import { BRAND_LOGO_SVG, withBrandCover } from "@/lib/brand-assets";

export type StrategyPackageData = CertificationPackageData;

export async function exportStrategyCertification(data: StrategyPackageData) {
  const gen = new CertificationMarkdownGenerator(data.documentation);
  const name = data.documentation.strategyName.replace(/\s+/g, "-").toLowerCase();
  const base = "strategies/" + name + "/";

  // Single source of truth for all 18 report documents + parameters snapshot.
  const files: Record<string, string> = gen.generateStrategyPackage(data);
  files[base + "assets/asf-logo.svg"] = BRAND_LOGO_SVG;

  // Brand cover on every generated markdown report (vector logo included in the bundle).
  for (const key of Object.keys(files)) {
    if (key.endsWith(".md")) files[key] = withBrandCover(files[key]);
  }

  try {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();

    for (const [path, content] of Object.entries(files)) {
      zip.file(path, content);
    }

    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${name}-certification-${new Date().toISOString().split("T")[0]}.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    return { success: true, files: Object.keys(files).length };
  } catch (err) {
    console.error("Export failed:", err);
    return { success: false, error: String(err) };
  }
}

export function generateSingleReport(
  type: string,
  data: StrategyPackageData
): string {
  const gen = new CertificationMarkdownGenerator(data.documentation);
  const map: Record<string, () => string> = {
    srd: () => gen.generateSRD(),
    sdd: () => gen.generateSDD(),
    functional: () => gen.generateChecklist("Functional Checklist", data.checklists.functional || []),
    triggers: () => gen.generateTriggerMatrix(data.triggerMatrix),
    alerts: () => gen.generateChecklist("Alert Checklist", data.checklists.alerts || []),
    orders: () => gen.generateChecklist("Order Management", data.checklists.orderMgmt || []),
    risk: () => gen.generateChecklist("Risk Management", data.checklists.risk || []),
    logic: () => gen.generateUATReport("Strategy Logic Testing", data.marketScenarios),
    api: () => gen.generateChecklist("API Testing", data.checklists.api || []),
    broker: () => gen.generateChecklist("Broker Testing", data.checklists.broker || []),
    uat: () => gen.generateUATReport("UAT Report", data.uatScenarios),
    "paper-trading": () => data.paperTrading ? gen.generatePaperTradingReport(data.paperTrading) : "Not completed",
    "live-pilot": () => data.livePilot.completed ? gen.generateLivePilotReport(data.livePilot.days, data.livePilot.notes) : "Not completed",
    certificate: () => data.certificate ? gen.generateCertificate(data.certificate) : "Not yet issued",
    "go-live": () => gen.generateGoLiveApproval(data.goLiveGate),
    "performance-benchmark": () => gen.generatePerformanceBenchmark(data.uatScenarios, data.paperTrading),
    "post-release": () => gen.generatePostReleaseMonitoring(),
    rollback: () => gen.generateRollbackPlan(),
  };
  const report = (map[type] || (() => "Report not found"))();
  return type === "rollback" || map[type] ? withBrandCover(report) : report;
}
