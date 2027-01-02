"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { motion } from "framer-motion";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import { useReportStore } from "@/stores/certification/report-store";
import { usePersistedStoreHydration } from "@/stores/certification/hydration";
import { sanitizeDownloadFilename } from "@/lib/download-filename";
import {
  ArrowLeft,
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bell,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Copy,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Gauge,
  Landmark,
  Lock,
  Plug,
  Rocket,
  Ruler,
  Shield,
  TrendingUp,
  Printer,
  Link2,
} from "lucide-react";
import Link from "next/link";

const reportSections = [
  { key: "srd", label: "Strategy Requirement Document", icon: ClipboardList },
  { key: "sdd", label: "Strategy Design Document", icon: Ruler },
  { key: "functionalChecklist", label: "Functional Checklist", icon: CheckCircle2 },
  { key: "triggerMatrix", label: "Trigger Validation Matrix", icon: FileSpreadsheet },
  { key: "alertChecklist", label: "Alert Testing Report", icon: Bell },
  { key: "orderManagement", label: "Order Management Testing", icon: BarChart3 },
  { key: "riskManagement", label: "Risk Management Testing", icon: Shield },
  { key: "strategyLogic", label: "Strategy Logic Testing", icon: FlaskConical },
  { key: "apiTesting", label: "API Testing Report", icon: Plug },
  { key: "brokerTesting", label: "Broker Testing Report", icon: Landmark },
  { key: "uatReport", label: "UAT Testing Report", icon: BookOpen },
  { key: "paperTradingReport", label: "Paper Trading Report (external — Kuber Alpha)", icon: TrendingUp },
  { key: "livePilotReport", label: "Live Pilot Report", icon: Rocket },
  { key: "certificate", label: "Strategy Release Certificate", icon: FileText },
  { key: "goLiveApproval", label: "Go-Live Approval Checklist", icon: Lock },
  { key: "performanceBenchmark", label: "Performance Benchmark Report", icon: Gauge },
  { key: "postReleaseMonitoring", label: "Post-Release Monitoring Report", icon: Activity },
  { key: "rollbackPlan", label: "Rollback & Recovery Plan", icon: ArrowLeftRight },
];

export default function ReportViewerPage() {
  const params = useParams();
  // Next.js App Router already decodes dynamic route params. Decoding again
  // throws URIError for legitimate names containing "%" (e.g. "100% NIFTY").
  const name = Array.isArray(params.name) ? params.name[0] : String(params.name ?? "");
  const { getReport } = useReportStore();
  const hydrated = usePersistedStoreHydration(useReportStore);
  const report = getReport(name);
  const [activeSection, setActiveSection] = useState("srd");
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-white">
        <StrategyFactoryNavbar />
        <main className="max-w-3xl mx-auto px-6 py-16 2xl:py-24 text-center">
          <FileText className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <div className="mx-auto mb-4 h-16 w-16 animate-pulse rounded-2xl bg-gray-100" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Loading report…</h1>
          <p className="text-gray-500">Restoring saved certification report from this browser.</p>
        </main>
        <StrategyFactoryFooter />
      </div>
    );
  }

  if (!report) {
    return (
      <div className="min-h-screen bg-white">
        <StrategyFactoryNavbar />
        <main className="max-w-3xl mx-auto px-6 py-16 2xl:py-24 text-center">
          <FileText className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Report Not Found</h1>
          <p className="text-gray-500 mb-4">
            Strategy &quot;{name}&quot; has no saved reports in this browser. Reports are stored locally after you save them during certification; clearing browser storage removes them.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
            <Link href="/strategy-factory/certification/reports" className="font-medium text-blue-600 hover:text-blue-700">
              ← Back to Reports
            </Link>
            <Link href="/strategy-factory/certification" className="text-gray-600 hover:text-gray-900">Run a new certification</Link>
          </div>
        </main>
        <StrategyFactoryFooter />
      </div>
    );
  }

  const activeContent = (report as any)[activeSection] || "";

  const downloadMarkdown = () => {
    const allContent = reportSections
      .map((s) => (report as any)[s.key] || "")
      .filter(Boolean)
      .join("\n\n---\n\n");
    const blob = new Blob([allContent], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = sanitizeDownloadFilename(`${name}-full-report.md`, "certification-report.md");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const copySection = () => {
    void navigator.clipboard?.writeText(activeContent).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyLink = () => {
    void navigator.clipboard?.writeText(window.location.href).catch(() => undefined);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };

  const completedSections = reportSections.filter((s) => Boolean((report as any)[s.key])).length;

  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6" data-testid="report-viewer">
        <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-gray-500">
          <Link href="/strategy-factory/certification/reports" className="text-blue-600 hover:underline">← All saved reports</Link>
          <span aria-hidden="true">/</span>
          <span>Certification report</span>
          <span aria-hidden="true">/</span>
          <span className="font-mono">{name}</span>
        </div>
        <div className="mb-4 flex flex-wrap items-start gap-3">
          <Link
            href="/strategy-factory/certification/reports"
            className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-50"
            aria-label="Back to saved reports"
            title="Back to saved reports"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-2xl font-bold text-gray-900">{report.strategyName}</h1>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
              <span className="rounded-full bg-gray-100 px-2 py-0.5 font-mono text-xs text-gray-700">v{report.version}</span>
              <span>Generated {new Date(report.generatedAt).toLocaleDateString("en-IN")}</span>
              <span>{completedSections} of {reportSections.length} sections with content</span>
              <span>Internal certification record</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyLink}
              className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
              title="Copy a link to this report"
            >
              {linkCopied ? <Check className="w-4 h-4 text-green-600" aria-hidden="true" /> : <Link2 className="w-4 h-4" aria-hidden="true" />}
              {linkCopied ? "Link copied" : "Copy link"}
            </button>
            <button
              type="button"
              onClick={copySection}
              className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              {copied ? <Check className="w-4 h-4 text-green-600" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
              {copied ? "Copied" : "Copy section"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              <Printer className="w-4 h-4" aria-hidden="true" /> Print / PDF
            </button>
            <button
              type="button"
              onClick={downloadMarkdown}
              className="flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Download className="w-4 h-4" aria-hidden="true" /> Download .md
            </button>
          </div>
        </div>

        <p data-testid="report-disclaimer" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
          Internal certification evidence only. A completed checklist or certificate here does not authorise live trading; Gate 4 remains NOT SIGNED and Kuber Alpha owns activation, validation and execution.
        </p>

        <div className="flex flex-col gap-6 lg:flex-row">
          <div className="lg:w-64 shrink-0">
            <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden sticky top-24">
              {reportSections.map((section) => {
                const SectionIcon = section.icon;
                return (
                  <button
                    key={section.key}
                    type="button"
                    onClick={() => setActiveSection(section.key)}
                    aria-pressed={activeSection === section.key}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-left text-sm transition-all border-b border-gray-50 last:border-0
                      ${activeSection === section.key ? "bg-blue-50 border-l-2 border-l-blue-600 text-blue-700 font-medium" : "text-gray-600 hover:bg-gray-50"}`}
                  >
                    <SectionIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{section.label}</span>
                    <span className="ml-auto text-xs text-gray-400" title={(report as any)[section.key] ? "Has content" : "Empty"} aria-label={(report as any)[section.key] ? "Has content" : "Empty"}>
                      {(report as any)[section.key] ? "•" : "○"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="bg-white border border-gray-100 rounded-2xl p-6 lg:p-8"
            >
              <div className="prose prose-sm max-w-none prose-headings:text-gray-900 prose-p:text-gray-700 prose-code:text-blue-600 prose-code:bg-blue-50 prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-th:bg-gray-50 prose-table:border-separate prose-table:border-spacing-0 prose-td:border prose-td:border-gray-100 prose-td:px-3 prose-td:py-2 prose-th:border prose-th:border-gray-200 prose-th:px-3 prose-th:py-2">
                <pre className="whitespace-pre-wrap font-sans text-sm text-gray-700 leading-relaxed bg-transparent p-0">
                  {activeContent}
                </pre>
              </div>
            </motion.div>
          </div>
        </div>
      </main>
      <StrategyFactoryFooter />
    </div>
  );
}
