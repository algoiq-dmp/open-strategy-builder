"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useCertificationStore } from "@/stores/certification/certification-store";
import { StrategyFactoryNavbar } from "@/components/strategy-factory/navbar";
import { StrategyFactoryFooter } from "@/components/strategy-factory/footer";
import {
  functionalChecklist,
  triggerValidationMatrix,
  alertChecklist,
  orderManagementChecklist,
  riskChecklist as riskChecklistData,
  apiChecklist as apiChecklistData,
  brokerChecklist as brokerChecklistData,
} from "@/data/strategy-factory/certification/checklists";
import { uatScenarios } from "@/data/strategy-factory/certification/uat-scenarios";
import { marketScenarios } from "@/data/strategy-factory/certification/scenario-testing";
import { exportStrategyCertification } from "@/lib/certification/export";
import { useReportStore } from "@/stores/certification/report-store";
import { usePersistedStoreHydration } from "@/stores/certification/hydration";
import type {
  CertificationPhase,
  TestStatus,
  ChecklistItem,
  TriggerValidation,
  TestCase,
  StrategyDocumentation,
  GoLiveGate,
} from "@/data/strategy-factory/certification/types";
import {
  Shield,
  FileText,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  ChevronRight,
  ChevronDown,
  Download,
  Printer,
  RefreshCw,
  Play,
  Lock,
  BarChart3,
  Zap,
  Activity,
  Globe,
  Terminal,
  Users,
  FileSpreadsheet,
  FolderOpen,
  TrendingUp,
  Gauge,
} from "lucide-react";
import Link from "next/link";

import { MarketingToc } from "@/components/strategy-factory/marketing-toc";
import { BoundaryBanner } from "@/components/strategy-factory/boundary-banner";
const phaseMeta: Record<CertificationPhase, { label: string; icon: typeof Shield; description: string }> = {
  documentation: { label: "Strategy Documentation", icon: FileText, description: "Define strategy parameters, objectives, and constraints" },
  functional: { label: "Functional Checklist", icon: CheckCircle2, description: "Verify all functional components work correctly" },
  triggers: { label: "Trigger Validation", icon: Zap, description: "Test every entry trigger individually" },
  alerts: { label: "Alert Testing", icon: Activity, description: "Verify all alert types fire correctly" },
  "order-mgmt": { label: "Order Management", icon: Terminal, description: "Validate order types and execution" },
  risk: { label: "Risk Management", icon: Shield, description: "Test all risk controls and limits" },
  logic: { label: "Strategy Logic", icon: Globe, description: "Test all market scenarios" },
  api: { label: "API Testing", icon: Activity, description: "Validate API connectivity and resilience" },
  broker: { label: "Broker Testing", icon: Users, description: "Test broker-specific integrations" },
  uat: { label: "UAT Testing", icon: FileSpreadsheet, description: "100+ test scenarios across 12 categories" },
  "paper-trading": { label: "Trading Validation (Kuber Alpha)", icon: TrendingUp, description: "External — paper/live validation is owned by Kuber Alpha" },
  "live-pilot": { label: "Live Pilot", icon: Play, description: "Limited capital deployment" },
  production: { label: "Go-Live & Certificate", icon: Gauge, description: "Final approval and release certificate" },
};

const statusIcon: Record<TestStatus, typeof CheckCircle2> = {
  pass: CheckCircle2,
  fail: XCircle,
  warning: AlertTriangle,
  pending: Clock,
  blocked: Lock,
};

const statusColor: Record<TestStatus, string> = {
  pass: "text-green-600 bg-green-50 border-green-200",
  fail: "text-red-600 bg-red-50 border-red-200",
  warning: "text-amber-600 bg-amber-50 border-amber-200",
  pending: "text-gray-400 bg-gray-50 border-gray-200",
  blocked: "text-purple-600 bg-purple-50 border-purple-200",
};

export default function CertificationPage() {
  const store = useCertificationStore();
  const hydrationReady = usePersistedStoreHydration(useCertificationStore);
  usePersistedStoreHydration(useReportStore);
  const [activePhase, setActivePhase] = useState<CertificationPhase>("documentation");
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["functional", "uat"]));

  useEffect(() => {
    // Wait for localStorage rehydration before seeding defaults so saved
    // certification progress is never overwritten during hydration.
    if (!hydrationReady) return;
    if (store.functionalChecklist.length === 0) {
      store.initializeChecklists({
        functionalChecklist,
        triggerMatrix: triggerValidationMatrix,
        alertChecklist,
        orderMgmtChecklist: orderManagementChecklist,
        riskChecklist: riskChecklistData,
        apiChecklist: apiChecklistData,
        brokerChecklist: brokerChecklistData,
        uatScenarios,
        marketScenarios,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrationReady]);

  const toggleSection = (s: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      next.has(s) ? next.delete(s) : next.add(s);
      return next;
    });
  };

  const progress = store.getPhaseProgress(activePhase);
  const overall = store.calculateReadiness();
  const phase = store.phases[activePhase];

  return (
    <div className="min-h-screen bg-white">
      <StrategyFactoryNavbar />
      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8">
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600">
              <Shield className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold text-gray-900">Strategy Certification</h1>
              <p className="text-base text-gray-600">Institutional-grade strategy release lifecycle</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 text-sm">
              <BarChart3 className="w-4 h-4 text-blue-600" aria-hidden="true" />
              <span className="font-medium">{overall}%</span>
              <span className="text-gray-500">Overall Readiness</span>
            </div>
            <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600">
              Phase {(Object.keys(phaseMeta) as CertificationPhase[]).indexOf(activePhase) + 1} of {Object.keys(phaseMeta).length}
            </span>
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800" data-testid="certification-gate4-badge">
              Gate 4: NOT SIGNED
            </span>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
            >
              Print / export evidence
            </button>
            <div className="h-2 min-w-32 flex-1 overflow-hidden rounded-full bg-gray-100">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-600"
                initial={{ width: 0 }}
                animate={{ width: `${overall}%` }}
                transition={{ duration: 0.5 }}
              />
            </div>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            Internal certification tracks documentation, checklists and approvals for handover. It never grants live-trading authorisation; Kuber Alpha owns deployment, execution and trading validation.
          </p>
          <BoundaryBanner compact className="mt-3" />
        </div>

        <div className="sticky top-16 z-20 mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white/95 px-3 py-2 text-xs shadow-sm backdrop-blur" data-testid="certification-sticky-progress">
          <span className="font-semibold text-gray-900">Current phase: {phaseMeta[activePhase].label}</span>
          <span className="text-gray-500">{progress.passed} passed · {progress.failed} failed · {progress.total - progress.passed - progress.failed} pending</span>
          <span className="ml-auto text-gray-500">Progress is saved in this browser for this session.</span>
        </div>

        <div className="flex flex-col lg:flex-row gap-6">
          {/* Phase Sidebar */}
          <div className="lg:w-72 shrink-0">
            <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden sticky top-24">
              {(Object.keys(phaseMeta) as CertificationPhase[]).map((p, i) => {
                const meta = phaseMeta[p];
                const pState = store.phases[p];
                const prog = store.getPhaseProgress(p);
                const isActive = activePhase === p;
                const isLocked = pState.status === "locked";
                return (
                  <button
                    key={p}
                    onClick={() => !isLocked && setActivePhase(p)}
                    disabled={isLocked}
                    className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-all border-b border-gray-50 last:border-0
                      ${isActive ? "bg-blue-50 border-l-2 border-l-blue-600" : "hover:bg-gray-50"}
                      ${isLocked ? "opacity-50 cursor-not-allowed" : ""}`}
                  >
                    <div className={`p-1.5 rounded-lg ${isActive ? "bg-blue-100" : "bg-gray-50"}`}>
                      <meta.icon className={`w-4 h-4 ${isActive ? "text-blue-600" : "text-gray-400"}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-gray-900 truncate">{meta.label}</div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <div className="flex-1 h-1 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${pState.status === "completed" ? "bg-green-500" : pState.status === "in-progress" ? "bg-blue-500" : "bg-gray-200"}`}
                            style={{ width: `${prog.pct}%` }}
                          />
                        </div>
                        <span className="text-xs text-gray-400 w-8 text-right">{prog.pct}%</span>
                      </div>
                    </div>
                    {isActive && <ChevronRight className="w-4 h-4 text-blue-600" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Content */}
          <div className="flex-1 min-w-0">
            <AnimatePresence mode="wait">
              <motion.div
                key={activePhase}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                {/* Phase Header */}
                <div className="bg-white border border-gray-100 rounded-2xl p-6 mb-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-xl font-bold text-gray-900">{phaseMeta[activePhase].label}</h2>
                    <span className={`px-3 py-1 rounded-lg text-sm font-medium ${
                      phase.status === "completed" ? "bg-green-50 text-green-700" :
                      phase.status === "in-progress" ? "bg-blue-50 text-blue-700" : "bg-gray-50 text-gray-500"
                    }`}>
                      {phase.status === "completed" ? "COMPLETED" : phase.status === "in-progress" ? "IN PROGRESS" : "LOCKED"}
                    </span>
                  </div>
                  <p className="text-gray-600 text-sm">{phaseMeta[activePhase].description}</p>
                  <div className="flex items-center gap-4 mt-4 text-base text-gray-600">
                    <span className="flex items-center gap-1"><CheckCircle2 className="w-4 h-4 text-green-500" /> {progress.passed} passed</span>
                    <span className="flex items-center gap-1"><XCircle className="w-4 h-4 text-red-500" /> {progress.failed} failed</span>
                    <span className="flex items-center gap-1"><Clock className="w-4 h-4 text-gray-400" /> {progress.total - progress.passed - progress.failed} pending</span>
                  </div>
                </div>

                {/* Documentation Phase */}
                {activePhase === "documentation" && <DocumentationPhase />}

                {/* Checklist Phases */}
                {(activePhase === "functional" || activePhase === "alerts" || activePhase === "order-mgmt" ||
                  activePhase === "risk" || activePhase === "api" || activePhase === "broker") && (
                  <ChecklistPhase
                    phase={activePhase}
                    items={activePhase === "functional" ? store.functionalChecklist :
                           activePhase === "alerts" ? store.alertChecklist :
                           activePhase === "order-mgmt" ? store.orderMgmtChecklist :
                           activePhase === "risk" ? store.riskChecklist :
                           activePhase === "api" ? store.apiChecklist : store.brokerChecklist}
                    onUpdate={(id, status, notes) => store.updateChecklistItem(
                      activePhase === "order-mgmt" ? "orderMgmt" : activePhase, id, status, notes
                    )}
                    expanded={expandedSections.has(activePhase)}
                    onToggle={() => toggleSection(activePhase)}
                  />
                )}

                {/* Trigger Phase */}
                {activePhase === "triggers" && (
                  <TriggerPhase
                    items={store.triggerMatrix}
                    onUpdate={(name, field, value) => store.updateTriggerValidation(name, field, value)}
                    expanded={expandedSections.has("triggers")}
                    onToggle={() => toggleSection("triggers")}
                  />
                )}

                {/* Logic/Scenarios Phase */}
                {activePhase === "logic" && (
                  <TestCasePhase
                    items={store.marketScenarios}
                    title="Market Scenario Testing"
                    onUpdate={(id, status, result, evidence) => store.updateTestCase(id, status, result, evidence)}
                    expanded={expandedSections.has("logic")}
                    onToggle={() => toggleSection("logic")}
                  />
                )}

                {/* UAT Phase */}
                {activePhase === "uat" && (
                  <TestCasePhase
                    items={store.uatScenarios}
                    title="UAT Testing (100+ Scenarios)"
                    onUpdate={(id, status, result, evidence) => store.updateTestCase(id, status, result, evidence)}
                    expanded={expandedSections.has("uat")}
                    onToggle={() => toggleSection("uat")}
                  />
                )}

                {/* Paper Trading Phase */}
                {activePhase === "paper-trading" && <PaperTradingPhase />}

                {/* Live Pilot Phase */}
                {activePhase === "live-pilot" && <LivePilotPhase />}

                {/* Production/Certificate Phase */}
                {activePhase === "production" && <CertificatePhase />}

                {/* Phase Actions */}
                {activePhase !== "production" && (
                  <div className="flex items-center gap-3 mt-6">
                    {phase.status === "in-progress" && (
                      <button
                        onClick={() => {
                          store.updatePhaseStatus(activePhase, "completed");
                          const phases = Object.keys(phaseMeta) as CertificationPhase[];
                          const idx = phases.indexOf(activePhase);
                          if (idx < phases.length - 1) {
                            store.updatePhaseStatus(phases[idx + 1], "in-progress");
                            setActivePhase(phases[idx + 1]);
                          }
                        }}
                        className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 transition-colors"
                      >
                        Complete Phase & Continue
                      </button>
                    )}
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </main>
      <MarketingToc />
      <StrategyFactoryFooter />
    </div>
  );
}

function DocumentationPhase() {
  const store = useCertificationStore();
  const [form, setForm] = useState<StrategyDocumentation>({
    strategyName: "", version: "1.0.0", owner: "", businessObjective: "",
    marketType: "Intraday", instruments: [], entryLogic: "", exitLogic: "",
    riskLogic: "", hedgingLogic: "", capitalAllocation: 0, expectedROI: 0,
    maxDrawdown: 0, knownLimitations: "",
  });

  const handleChange = (field: keyof StrategyDocumentation, value: any) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = () => {
    store.setDocumentation(form);
  };

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[
          { label: "Strategy Name", field: "strategyName" as const, type: "text" },
          { label: "Version", field: "version" as const, type: "text" },
          { label: "Strategy Owner", field: "owner" as const, type: "text" },
          { label: "Market Type", field: "marketType" as const, type: "select", options: ["Intraday", "Positional", "Expiry", "Monthly", "Multi"] },
          { label: "Capital Allocation (₹)", field: "capitalAllocation" as const, type: "number" },
          { label: "Expected ROI (%)", field: "expectedROI" as const, type: "number" },
          { label: "Max Drawdown (%)", field: "maxDrawdown" as const, type: "number" },
        ].map((f) => (
          <div key={f.field}>
            <label className="block text-sm font-medium text-gray-700 mb-1">{f.label}</label>
            {f.type === "select" ? (
              <select
                value={String(form[f.field])}
                onChange={(e) => handleChange(f.field, e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                {(f.options || []).map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : (
              <input
                type={f.type}
                value={String(form[f.field])}
                onChange={(e) => handleChange(f.field, f.type === "number" ? Number(e.target.value) : e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            )}
          </div>
        ))}
      </div>
      {["businessObjective", "entryLogic", "exitLogic", "riskLogic", "hedgingLogic", "knownLimitations"].map((field) => (
        <div key={field} className="mt-4">
          <label className="block text-sm font-medium text-gray-700 mb-1 capitalize">{field.replace(/([A-Z])/g, " $1")}</label>
          <textarea
            value={String(form[field as keyof StrategyDocumentation] || "")}
            onChange={(e) => handleChange(field as keyof StrategyDocumentation, e.target.value)}
            rows={3}
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>
      ))}
      <button
        onClick={handleSubmit}
        className="mt-6 px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 transition-colors"
      >
        Save Documentation & Start Certification
      </button>
    </div>
  );
}

function ChecklistPhase({ phase, items, onUpdate, expanded, onToggle }: {
  phase: string;
  items: ChecklistItem[];
  onUpdate: (id: string, status: TestStatus, notes?: string) => void;
  expanded: boolean;
  onToggle: () => void;
}) {
  const byCategory = items.reduce((acc, item) => {
    (acc[item.category] ||= []).push(item);
    return acc;
  }, {} as Record<string, ChecklistItem[]>);

  return (
    <div className="space-y-4">
      {Object.entries(byCategory).map(([cat, catItems]) => (
        <div key={cat} className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
          <button onClick={onToggle} className="w-full px-6 py-4 flex items-center justify-between hover:bg-gray-50">
            <div className="flex items-center gap-3">
              <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
              <span className="font-medium text-gray-900 text-sm">{cat}</span>
            </div>
            <span className="text-sm text-gray-500">
              {catItems.filter((i) => i.status === "pass").length}/{catItems.length}
            </span>
          </button>
          {expanded && (
            <div className="px-6 pb-4 space-y-2">
              {catItems.map((item) => {
                const Icon = statusIcon[item.status];
                return (
                  <div key={item.id} className="flex items-center gap-3 p-3 rounded-xl bg-gray-50">
                    <div className={`p-1 rounded-md ${statusColor[item.status]}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{item.label}</p>
                      <p className="text-sm text-gray-500">{item.description}</p>
                    </div>
                    <select
                      value={item.status}
                      onChange={(e) => onUpdate(item.id, e.target.value as TestStatus)}
                      className="text-sm border border-gray-200 rounded-lg px-2 py-1 bg-white focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="pending">Pending</option>
                      <option value="pass">Pass</option>
                      <option value="fail">Fail</option>
                      <option value="warning">Warning</option>
                      <option value="blocked">Blocked</option>
                    </select>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function TriggerPhase({ items, onUpdate, expanded, onToggle }: {
  items: TriggerValidation[];
  onUpdate: (name: string, field: keyof TriggerValidation, value: TestStatus) => void;
  expanded: boolean;
  onToggle: () => void;
}) {
  const fields: (keyof TriggerValidation)[] = ["conditionMet", "triggerFired", "orderSent", "executionSuccess", "retryHandled", "duplicatePrevented"];

  return (
    <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
      <button onClick={onToggle} className="w-full px-6 py-4 flex items-center justify-between hover:bg-gray-50">
        <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
        <span className="font-medium text-gray-900 text-sm">Trigger Validation Matrix</span>
        <span className="text-sm text-gray-500">{items.length} triggers</span>
      </button>
      {expanded && (
        <div className="px-6 pb-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="text-left py-2 font-medium text-gray-700">Trigger</th>
                {fields.map((f) => <th key={f} className="text-center py-2 px-1 text-sm text-gray-500 w-16">{f.replace(/([A-Z])/g, " $1")}</th>)}
              </tr>
            </thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.triggerName} className="border-b border-gray-50">
                  <td className="py-2 font-medium text-gray-900 text-xs">{t.triggerName}</td>
                  {fields.map((f) => {
                    const val = t[f] as TestStatus;
                    return (
                      <td key={f} className="text-center py-1">
                        <select
                          value={val}
                          onChange={(e) => onUpdate(t.triggerName, f, e.target.value as TestStatus)}
                          className="text-sm border border-gray-200 rounded px-1 py-0.5 bg-white w-14"
                        >
                          <option value="pending">-</option>
                          <option value="pass">Yes</option>
                          <option value="fail">No</option>
                          <option value="warning">Warning</option>
                        </select>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function TestCasePhase({ items, title, onUpdate, expanded, onToggle }: {
  items: TestCase[];
  title: string;
  onUpdate: (id: string, status: TestStatus, result?: string, evidence?: string) => void;
  expanded: boolean;
  onToggle: () => void;
}) {
  const byCategory = items.reduce((acc, tc) => {
    (acc[tc.category] ||= []).push(tc);
    return acc;
  }, {} as Record<string, TestCase[]>);

  return (
    <div className="space-y-4">
      {Object.entries(byCategory).map(([cat, catTests]) => (
        <div key={cat} className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
          <button onClick={onToggle} className="w-full px-6 py-4 flex items-center justify-between hover:bg-gray-50">
            <div className="flex items-center gap-3">
              <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
              <span className="font-medium text-gray-900 text-sm">{cat}</span>
            </div>
            <span className="text-sm text-gray-500">
              {catTests.filter((t) => t.status === "pass").length}/{catTests.length} tests
            </span>
          </button>
          {expanded && (
            <div className="px-6 pb-4 space-y-3">
              {catTests.map((tc) => {
                const Icon = statusIcon[tc.status];
                return (
                  <div key={tc.id} className={`p-4 rounded-xl border ${statusColor[tc.status]}`}>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="text-xs font-mono text-gray-500">{tc.id}</span>
                        <span className={`text-xs px-1.5 py-0.5 rounded ${tc.severity === "critical" ? "bg-red-100 text-red-700" : tc.severity === "high" ? "bg-orange-100 text-orange-700" : "bg-gray-100 text-gray-600"}`}>
                          {tc.severity}
                        </span>
                      </div>
                      <select
                        value={tc.status}
                        onChange={(e) => onUpdate(tc.id, e.target.value as TestStatus, tc.actualResult, tc.evidence)}
                        className="text-sm border border-gray-200 rounded-lg px-2 py-1 bg-white"
                      >
                        <option value="pending">Pending</option>
                        <option value="pass">Pass</option>
                        <option value="fail">Fail</option>
                        <option value="warning">Warning</option>
                        <option value="blocked">Blocked</option>
                      </select>
                    </div>
                    <p className="text-sm font-medium text-gray-900 mb-1">{tc.description}</p>
                    <p className="text-sm text-gray-500">Expected: {tc.expectedResult}</p>
                    {tc.actualResult && <p className="text-sm text-gray-500 mt-1">Actual: {tc.actualResult}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function PaperTradingPhase() {
  const store = useCertificationStore();
  const [form, setForm] = useState({
    tradingDays: 30, bullishDays: 0, bearishDays: 0, sidewaysDays: 0,
    expiryDays: 0, highIVDays: 0, lowIVDays: 0, winRate: 0, roi: 0,
    drawdown: 0, sharpeRatio: 0, maxConsecutiveLosses: 0, profitFactor: 0,
    averageTrade: 0, slippage: 0,
  });

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-6">
      <h3 className="font-semibold text-gray-900 mb-4">Trading Validation Record (Kuber Alpha — not run in Strategy Factory)</h3>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {Object.entries(form).map(([key, val]) => (
          <div key={key}>
            <label className="block text-sm text-gray-500 mb-1 capitalize">{key.replace(/([A-Z])/g, " $1")}</label>
            <input
              type="number"
              value={val}
              onChange={(e) => setForm((p) => ({ ...p, [key]: Number(e.target.value) }))}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
            />
          </div>
        ))}
      </div>
      <button
        onClick={() => store.setPaperTrading(form)}
        className="px-6 py-2 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700"
      >
        Record External Validation Results
      </button>
    </div>
  );
}

function LivePilotPhase() {
  const store = useCertificationStore();
  const [days, setDays] = useState(store.livePilot.days);
  const [notes, setNotes] = useState(store.livePilot.notes);

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-6">
      <h3 className="font-semibold text-gray-900 mb-4">Live Pilot — Limited Capital Deployment</h3>
      <div className="space-y-4 max-w-md">
        <div>
          <label className="block text-sm text-gray-500 mb-1">Trading Days Completed</label>
          <input type="number" value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-sm text-gray-500 mb-1">Notes</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => store.setLivePilot({ completed: true, days, notes })}
            className="px-6 py-2 bg-green-600 text-white text-sm font-medium rounded-xl hover:bg-green-700"
          >
            Complete Live Pilot
          </button>
        </div>
      </div>
    </div>
  );
}

function CertificatePhase() {
  const store = useCertificationStore();
  const reportStore = useReportStore();
  const gate = store.goLiveGate;
  const [exporting, setExporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const allGates = [
    { label: "Functional Tests 100%", passed: gate.functionalTests.passed >= gate.functionalTests.required, detail: `${gate.functionalTests.passed}/${gate.functionalTests.required}` },
    { label: "Risk Tests 100%", passed: gate.riskTests.passed >= gate.riskTests.required, detail: `${gate.riskTests.passed}/${gate.riskTests.required}` },
    { label: "Order Management 100%", passed: gate.orderMgmt.passed >= gate.orderMgmt.required, detail: `${gate.orderMgmt.passed}/${gate.orderMgmt.required}` },
    { label: "Trigger Validation 100%", passed: gate.triggerValidation.passed >= gate.triggerValidation.required, detail: `${gate.triggerValidation.passed}/${gate.triggerValidation.required}` },
    { label: "Alert Validation 100%", passed: gate.alertValidation.passed >= gate.alertValidation.required, detail: `${gate.alertValidation.passed}/${gate.alertValidation.required}` },
    { label: "UAT ≥ 98%", passed: gate.uat.passed >= 98, detail: `${gate.uat.passed}/${gate.uat.required}` },
    { label: "Validation record captured (external)", passed: gate.paperTrading },
    { label: "Live Pilot Completed", passed: gate.livePilot },
    { label: "Risk Team Approval", passed: gate.riskTeamApproval },
    { label: "QA Approval", passed: gate.qaApproval },
    { label: "Product Owner Approval", passed: gate.productOwnerApproval },
    { label: "Compliance Approval", passed: gate.complianceApproval },
    { label: "CTO Approval", passed: gate.ctoApproval },
  ];

  const allPassed = allGates.every((g) => g.passed);
  const approvalGates: Array<{
    key: keyof Pick<
      GoLiveGate,
      "riskTeamApproval" | "qaApproval" | "productOwnerApproval" | "complianceApproval" | "ctoApproval"
    >;
    label: string;
    description: string;
  }> = [
    { key: "riskTeamApproval", label: "Risk Team Approval", description: "Risk governance sign-off completed" },
    { key: "qaApproval", label: "QA Approval", description: "Independent QA sign-off completed" },
    { key: "productOwnerApproval", label: "Product Owner Approval", description: "Business owner sign-off completed" },
    { key: "complianceApproval", label: "Compliance Approval", description: "Compliance review completed" },
    { key: "ctoApproval", label: "CTO Approval", description: "Technology sign-off completed" },
  ];

  const handleExport = async () => {
    if (!store.documentation) return;
    setExporting(true);
    await exportStrategyCertification({
      documentation: store.documentation,
      checklists: {
        functional: store.functionalChecklist,
        alerts: store.alertChecklist,
        orderMgmt: store.orderMgmtChecklist,
        risk: store.riskChecklist,
        api: store.apiChecklist,
        broker: store.brokerChecklist,
      },
      triggerMatrix: store.triggerMatrix,
      uatScenarios: store.uatScenarios,
      marketScenarios: store.marketScenarios,
      paperTrading: store.paperTrading,
      livePilot: store.livePilot,
      certificate: store.certificate,
      goLiveGate: store.goLiveGate,
    });
    setExporting(false);
  };

  const handleSaveReports = async () => {
    if (!store.documentation) return;
    setSaving(true);
    try {
      const { generateSingleReport } = await import("@/lib/certification/export");
      const pkg = {
        documentation: store.documentation,
        checklists: {
          functional: store.functionalChecklist,
          alerts: store.alertChecklist,
          orderMgmt: store.orderMgmtChecklist,
          risk: store.riskChecklist,
          api: store.apiChecklist,
          broker: store.brokerChecklist,
        },
        triggerMatrix: store.triggerMatrix,
        uatScenarios: store.uatScenarios,
        marketScenarios: store.marketScenarios,
        paperTrading: store.paperTrading,
        livePilot: store.livePilot,
        certificate: store.certificate,
        goLiveGate: store.goLiveGate,
      };
      reportStore.saveReport(store.documentation.strategyName, {
        strategyName: store.documentation.strategyName,
        version: store.documentation.version,
        generatedAt: new Date().toISOString(),
        srd: generateSingleReport("srd", pkg),
        sdd: generateSingleReport("sdd", pkg),
        functionalChecklist: generateSingleReport("functional", pkg),
        triggerMatrix: generateSingleReport("triggers", pkg),
        alertChecklist: generateSingleReport("alerts", pkg),
        orderManagement: generateSingleReport("orders", pkg),
        riskManagement: generateSingleReport("risk", pkg),
        strategyLogic: generateSingleReport("logic", pkg),
        apiTesting: generateSingleReport("api", pkg),
        brokerTesting: generateSingleReport("broker", pkg),
        uatReport: generateSingleReport("uat", pkg),
        paperTradingReport: generateSingleReport("paper-trading", pkg),
        livePilotReport: generateSingleReport("live-pilot", pkg),
        certificate: generateSingleReport("certificate", pkg),
        goLiveApproval: generateSingleReport("go-live", pkg),
        performanceBenchmark: generateSingleReport("performance-benchmark", pkg),
        postReleaseMonitoring: generateSingleReport("post-release", pkg),
        rollbackPlan: generateSingleReport("rollback", pkg),
        parameters: JSON.stringify({
          strategyName: store.documentation.strategyName,
          version: store.documentation.version,
          marketType: store.documentation.marketType,
          capitalAllocation: store.documentation.capitalAllocation,
          expectedROI: store.documentation.expectedROI,
          maxDrawdown: store.documentation.maxDrawdown,
          totalTests: store.uatScenarios.length + store.marketScenarios.length + store.functionalChecklist.length + store.alertChecklist.length + store.orderMgmtChecklist.length + store.riskChecklist.length + store.apiChecklist.length + store.brokerChecklist.length,
          passedTests: [...store.uatScenarios, ...store.marketScenarios, ...store.functionalChecklist, ...store.alertChecklist, ...store.orderMgmtChecklist, ...store.riskChecklist, ...store.apiChecklist, ...store.brokerChecklist].filter((t) => t.status === "pass").length,
          paperTrading: store.paperTrading,
          livePilot: store.livePilot,
          gates: store.goLiveGate,
        }, null, 2),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-gray-100 rounded-2xl p-6">
        <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
          <Gauge className="w-5 h-5 text-blue-600" />
          Go-Live Gate Checklist
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {allGates.map((gate) => (
            <div key={gate.label} className={`flex items-center gap-3 p-3 rounded-xl border ${gate.passed ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`}>
              {gate.passed ? <CheckCircle2 className="w-5 h-5 text-green-600" /> : <XCircle className="w-5 h-5 text-red-600" />}
              <div className="flex-1">
                <span className="text-sm font-medium text-gray-900">{gate.label}</span>
                {gate.detail && <span className="text-sm text-gray-500 ml-2">({gate.detail})</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white border border-gray-100 rounded-2xl p-6">
        <h3 className="font-semibold text-gray-900 mb-1 flex items-center gap-2">
          <Users className="w-5 h-5 text-blue-600" /> Approval Sign-offs
        </h3>
        <p className="text-sm text-gray-500 mb-4">
          Record each required approval sign-off to satisfy the Go-Live gate checklist. Checking a box is an operator
          attestation for this local certification workspace; it does not activate live trading in Kuber Alpha.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {approvalGates.map((approval) => (
            <label
              key={approval.key}
              className="flex items-start gap-3 rounded-xl border border-gray-100 p-3 cursor-pointer hover:bg-gray-50"
            >
              <input
                type="checkbox"
                checked={gate[approval.key]}
                onChange={(e) => store.setGoLiveGate({ [approval.key]: e.target.checked } as Partial<GoLiveGate>)}
                aria-label={approval.label}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                <span className="block text-sm font-medium text-gray-900">{approval.label}</span>
                <span className="block text-sm text-gray-500">{approval.description}</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className={`bg-white border rounded-2xl p-8 text-center ${allPassed ? "border-green-200" : "border-gray-100"}`}>
        {allPassed ? (
          <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }}>
            <CheckCircle2 className="w-16 h-16 text-green-500 mx-auto mb-4" />
            <h3 className="text-2xl font-bold text-gray-900 mb-2">Strategy Certified</h3>
            <p className="text-gray-600 mb-4">All gates passed. Ready for production release.</p>
            <div className="flex items-center justify-center gap-3 flex-wrap">
              <button
                onClick={handleSaveReports}
                disabled={saving}
                className="px-6 py-2.5 bg-green-600 text-white text-sm font-medium rounded-xl hover:bg-green-700 disabled:opacity-50 flex items-center gap-2"
              >
                <FileSpreadsheet className="w-4 h-4" /> {saving ? "Saving..." : "Save Reports"}
              </button>
              <button
                onClick={handleExport}
                disabled={exporting}
                className="px-6 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-xl hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
              >
                <Download className="w-4 h-4" /> {exporting ? "Exporting..." : "Export ZIP"}
              </button>
              <Link
                href="/strategy-factory/certification/reports"
                className="px-6 py-2.5 bg-white border border-gray-200 text-gray-700 text-sm font-medium rounded-xl hover:bg-gray-50 flex items-center gap-2"
              >
                <FolderOpen className="w-4 h-4" /> View Reports
              </Link>
            </div>
          </motion.div>
        ) : (
          <div>
            <AlertTriangle className="w-16 h-16 text-amber-500 mx-auto mb-4" />
            <h3 className="text-2xl font-bold text-gray-900 mb-2">Gates Not Met</h3>
            <p className="text-gray-600 mb-2">
              {allGates.filter((g) => !g.passed).length} of {allGates.length} gates require attention.
            </p>
            <p className="text-sm text-gray-400">Complete all preceding phases to unlock the certificate.</p>
          </div>
        )}
      </div>
    </div>
  );
}
