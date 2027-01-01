import type { ReportFacts, TestCaseResult } from './strategy-testing.types';
import { brandMarkdownLines, brandPdfHeaderOps } from '../../common/brand-pdf';
import { buildRichTestReportPdf } from './rich-pdf';

export const REPORT_SECTIONS = [
  'Strategy Name and Strategy ID',
  'Strategy Version',
  'Strategy Logic Summary',
  'Entry and Exit Conditions',
  'Safety Configuration',
  'Testing Environment',
  'Test Case Inventory',
  'Functional Test Results',
  'Scenario Test Results',
  'Loop Prevention Test Results',
  'Duplicate Order Testing',
  'Broker Connectivity Testing',
  'Position Reconciliation Testing',
  'Stress Testing',
  'Latency Measurements',
  'Bug Register',
  'Screenshots and Relevant Logs',
  'Failed Test Cases',
  'Resolved Issues',
  'Outstanding Risks',
  'Developer Declaration',
  'QA Approval',
  'Final Release Recommendation',
  'Testing Date and Report Version',
] as const;

function jsonBlock(value: unknown): string {
  try {
    return JSON.stringify(value ?? null, null, 2);
  } catch {
    return String(value);
  }
}

function jsonCompact(value: unknown): string {
  try {
    const text = JSON.stringify(value ?? null);
    return text.length > 400 ? text.slice(0, 397) + '...' : text;
  } catch {
    return String(value);
  }
}

function table(headers: string[], rows: string[][]): string {
  const esc = (v: string) => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const lines = [
    `| ${headers.map(esc).join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.map((c) => esc(c)).join(' | ')} |`),
  ];
  return lines.join('\n');
}

function casesByModule(cases: TestCaseResult[], module: string): TestCaseResult[] {
  return cases.filter((c) => c.module === module);
}

function resultSummaryLine(cases: TestCaseResult[]): string {
  const passed = cases.filter((c) => c.status === 'PASS').length;
  const failed = cases.filter((c) => c.status === 'FAIL').length;
  const pending = cases.filter((c) => c.status === 'PENDING').length;
  return `${cases.length} test cases · ${passed} passed · ${failed} failed · ${pending} pending`;
}

/**
 * Builds the mandatory 24-section Markdown first-time testing report.
 * The PDF generator below renders the same Markdown content so both reports
 * contain identical core testing information.
 */
export function buildMarkdownReport(facts: ReportFacts): string {
  const s = facts.strategy ?? {};
  const legs = facts.legs ?? [];
  const cases = facts.testCases ?? [];
  const failedCases = cases.filter((c) => c.status === 'FAIL');
  const bugs = facts.bugs ?? [];
  const openBugs = bugs.filter((b) => String(b.status ?? 'OPEN').toUpperCase() !== 'RESOLVED' && String(b.status ?? 'OPEN').toUpperCase() !== 'CLOSED');
  const resolvedBugs = bugs.filter((b) => !openBugs.includes(b));
  const approval = facts.approval;
  const loopCases = casesByModule(cases, 'LOOP_PREVENTION');
  const scenarioCases = casesByModule(cases, 'SCENARIO');
  const functionalCases = casesByModule(cases, 'FUNCTIONAL');
  const stressCases = casesByModule(cases, 'STRESS_REGRESSION');
  const docCases = casesByModule(cases, 'DOCUMENTATION');

  const lines: string[] = [];
  lines.push(...brandMarkdownLines());
  lines.push(`# Strategy First-Time Test Report`);
  lines.push('');
  lines.push(`Generated: ${facts.generatedAt}`);
  lines.push(`Report version: ${facts.reportVersion}`);
  lines.push(`Framework: Strategy Factory Strategy Quality & Safety Testing Framework v1.0`);
  lines.push('');
  lines.push(`## 1. Strategy Name and Strategy ID`);
  lines.push('');
  lines.push(`- **Strategy name:** ${s.name ?? '—'}`);
  lines.push(`- **Strategy ID:** ${s.id ?? '—'}`);
  lines.push(`- **Strategy family:** ${s.family ?? '—'}`);
  lines.push(`- **Active legs:** ${legs.filter((l) => l?.enabled !== false).length} (total ${legs.length})`);
  lines.push('');
  lines.push(`## 2. Strategy Version`);
  lines.push('');
  lines.push(`- **Strategy version:** ${s.version ?? '—'}`);
  lines.push(`- **Configuration hash:** ${facts.run?.configHash ?? '—'}`);
  lines.push(`- **Testing run ID:** ${facts.run?.id ?? '—'}`);
  lines.push(`- **Run trigger:** ${facts.run?.trigger ?? '—'} (scope ${facts.run?.scope ?? 'ALL'})`);
  lines.push('');
  lines.push(`## 3. Strategy Logic Summary`);
  lines.push('');
  lines.push(`${s.description ?? 'No description supplied.'}`);
  lines.push('');
  lines.push(`- Objective: ${s.objective ?? '—'}`);
  lines.push(`- Risk profile: ${s.riskProfile ?? '—'}`);
  lines.push(`- Creation mode: ${s.creationMode ?? '—'}`);
  lines.push(`- Market selection: ${jsonCompact(s.marketSelection)}`);
  lines.push(`- Legs: ${legs.map((l) => `#${l.legNumber} ${l.action} ${l.side} ${l.strikeMethod}${l.strikeDistance ? `±${l.strikeDistance}` : ''} qty ${l.quantity} ${l.expiry}`).join('; ') || '—'}`);
  lines.push('');
  lines.push(`## 4. Entry and Exit Conditions`);
  lines.push('');
  lines.push('### Entry conditions');
  lines.push('```json');
  lines.push(jsonBlock(s.entryRules));
  lines.push('```');
  lines.push('### Exit conditions');
  lines.push('```json');
  lines.push(jsonBlock(s.exitConfig));
  lines.push('```');
  lines.push('### Stop loss / risk policy');
  lines.push('```json');
  lines.push(jsonBlock({ stopLossConfig: s.stopLossConfig, riskPolicy: s.riskPolicy }));
  lines.push('```');
  lines.push('');
  lines.push(`## 5. Safety Configuration`);
  lines.push('');
  lines.push(table(
    ['Parameter', 'Value'],
    Object.entries(facts.safety ?? {}).map(([k, v]) => [k, typeof v === 'object' ? jsonCompact(v) : String(v)]),
  ));
  lines.push('');
  lines.push(`## 6. Testing Environment`);
  lines.push('');
  lines.push('```json');
  lines.push(jsonBlock(facts.environment));
  lines.push('```');
  lines.push('');
  lines.push(`## 7. Test Case Inventory`);
  lines.push('');
  lines.push(resultSummaryLine(cases));
  lines.push('');
  lines.push(table(
    ['Test Case ID', 'Module', 'Severity', 'Status', 'Title'],
    cases.map((c) => [c.testCaseId, c.module, c.severity, c.status, c.title]),
  ));
  lines.push('');
  lines.push(`## 8. Functional Test Results`);
  lines.push('');
  lines.push(resultSummaryLine(functionalCases));
  lines.push('');
  lines.push(table(
    ['Test Case ID', 'Expected', 'Actual', 'Status'],
    functionalCases.map((c) => [c.testCaseId, c.expectedBehavior, c.actualBehavior, c.status]),
  ));
  lines.push('');
  lines.push(`## 9. Scenario Test Results`);
  lines.push('');
  lines.push(resultSummaryLine(scenarioCases));
  lines.push('');
  lines.push(table(
    ['Test Case ID', 'Scenario', 'Expected', 'Actual', 'Status'],
    scenarioCases.map((c) => [c.testCaseId, c.scenario, c.expectedBehavior, c.actualBehavior, c.status]),
  ));
  lines.push('');
  lines.push(`## 10. Loop Prevention Test Results`);
  lines.push('');
  lines.push(resultSummaryLine(loopCases));
  lines.push('');
  lines.push(table(
    ['Test Case ID', 'Scenario', 'Expected', 'Actual', 'Status'],
    loopCases.map((c) => [c.testCaseId, c.title, c.expectedBehavior, c.actualBehavior, c.status]),
  ));
  lines.push('');
  lines.push(`Safety suite summary: ${jsonCompact(facts.safetyResult)}`);
  lines.push('');
  lines.push(`## 11. Duplicate Order Testing`);
  lines.push('');
  const dupCases = cases.filter((c) => /duplicate|idempot|repeated|retry|timeout/i.test(`${c.title} ${c.testCaseId}`));
  lines.push(resultSummaryLine(dupCases));
  lines.push('');
  lines.push(table(
    ['Test Case ID', 'Title', 'Expected', 'Actual', 'Status'],
    dupCases.map((c) => [c.testCaseId, c.title, c.expectedBehavior, c.actualBehavior, c.status]),
  ));
  lines.push('');
  lines.push(`## 12. Broker Connectivity Testing`);
  lines.push('');
  const brokerCases = cases.filter((c) => /STR-API|STR-DELAY|STR-REJECT|STR-PARTIAL|STR-PENDING|broker|connect/i.test(`${c.testCaseId} ${c.title}`));
  lines.push(resultSummaryLine(brokerCases));
  lines.push(`Broker probe mode: ${facts.metrics?.brokerProbeMode ?? 'CONTROLLED_SIMULATION'}`);
  lines.push('Note: controlled/simulated order lifecycle tests verify the Strategy Factory safety controls; live broker execution remains gated by Kuber Alpha/Vega and Gate 4 (not authorised by this report).');
  lines.push('');
  lines.push(`## 13. Position Reconciliation Testing`);
  lines.push('');
  const reconCases = cases.filter((c) => /reconcil|position mismatch|position mismatch|restart|position/i.test(`${c.testCaseId} ${c.title}`));
  lines.push(resultSummaryLine(reconCases));
  lines.push('');
  lines.push(table(
    ['Test Case ID', 'Title', 'Actual', 'Status'],
    reconCases.map((c) => [c.testCaseId, c.title, c.actualBehavior, c.status]),
  ));
  lines.push('');
  lines.push(`## 14. Stress Testing`);
  lines.push('');
  lines.push(resultSummaryLine(stressCases));
  lines.push('');
  lines.push(table(
    ['Test Case ID', 'Title', 'Actual', 'Status'],
    stressCases.map((c) => [c.testCaseId, c.title, c.actualBehavior, c.status]),
  ));
  lines.push('');
  lines.push(`## 15. Latency Measurements`);
  lines.push('');
  lines.push('```json');
  lines.push(jsonBlock({ ...facts.metrics?.executionLatencyMs, scenarioCount: facts.metrics?.scenarioCount, stressTicks: facts.metrics?.stressTicks, memoryDeltaMb: facts.metrics?.memoryDeltaMb }));
  lines.push('```');
  lines.push('');
  lines.push(`Health score: **${facts.health?.healthScore ?? 0}/100** (raw ${facts.health?.rawScore ?? 0}, critical override ${facts.health?.criticalOverride ? 'YES' : 'no'})`);
  lines.push('');
  lines.push(table(
    ['Component', 'Weight', 'Earned', 'Percent'],
    (facts.health?.breakdown ?? []).map((b) => [b.label, String(b.weight), b.earned.toFixed(2), `${b.percent}%`]),
  ));
  lines.push('');
  lines.push(`## 16. Bug Register`);
  lines.push('');
  lines.push(openBugs.length === 0 ? 'No open bugs recorded against this strategy.' : table(
    ['Bug ID', 'Severity', 'Status', 'Title', 'Description'],
    bugs.map((b) => [String(b.id ?? ''), String(b.severity ?? 'MEDIUM'), String(b.status ?? 'OPEN'), String(b.title ?? ''), String(b.description ?? '')]),
  ));
  lines.push('');
  lines.push(`## 17. Screenshots and Relevant Logs`);
  lines.push('');
  lines.push('- Execution log artifacts are saved next to this report under `Test_Execution_Logs/`.');
  const shotManifest = facts.screenshots;
  if (shotManifest?.screenshots?.length) {
    const captured = shotManifest.screenshots.filter((s) => s.status === 'CAPTURED');
    lines.push(`- Browser screenshot evidence: ${captured.length} of ${shotManifest.screenshots.length} page(s) captured into \`Screenshots/\` (manifest: \`screenshots.json\`).`);
    for (const shot of shotManifest.screenshots) {
      if (shot.status === 'CAPTURED') {
        lines.push(`  - ${shot.name}: \`${shot.fileName}\` (${shot.route}, ${shot.width ?? '?'}x${shot.height ?? '?'}, ${shot.bytes ?? 0} bytes, sha256 ${String(shot.sha256 ?? '').slice(0, 12)}...)`);
      } else {
        lines.push(`  - ${shot.name}: ${shot.status}${shot.error ? ` - ${shot.error}` : ''}`);
      }
    }
  } else {
    lines.push('- `Screenshots/` is prepared for UI-captured evidence; no browser screenshot manifest was attached to this run.');
  }
  lines.push('- No synthetic screenshots are generated.');
  lines.push('- Failed test error logs are included in `Test_Cases.json` and in the failed test section below.');
  lines.push('');
  lines.push(`## 18. Failed Test Cases`);
  lines.push('');
  if (failedCases.length === 0) lines.push('No failed test cases in this run.');
  else {
    lines.push(table(
      ['Test Case ID', 'Severity', 'Title', 'Error Details'],
      failedCases.map((c) => [c.testCaseId, c.severity, c.title, c.errorDetails ?? c.actualBehavior]),
    ));
  }
  lines.push('');
  lines.push(`## 19. Resolved Issues`);
  lines.push('');
  if (resolvedBugs.length === 0) lines.push('No resolved bug records linked to this strategy.');
  else {
    lines.push(table(
      ['Bug ID', 'Severity', 'Title', 'Resolution'],
      resolvedBugs.map((b) => [String(b.id ?? ''), String(b.severity ?? ''), String(b.title ?? ''), String(b.resolutionNotes ?? '')]),
    ));
  }
  lines.push('');
  lines.push(`## 20. Outstanding Risks`);
  lines.push('');
  const risks: string[] = [];
  if (openBugs.length > 0) risks.push(`${openBugs.length} open bug(s) in the bug register.`);
  if (facts.health?.criticalOverride) risks.push('Critical safety test failure override is active — release approval is blocked.');
  if (failedCases.length > 0) risks.push(`${failedCases.length} failed test case(s) must be fixed and regression-tested.`);
  risks.push('Automated tests validate Strategy Factory configuration, rule evaluation and order-state safety with controlled simulations; they do not replace paper-trading validation and controlled Kuber Alpha/Vega integration before live approval.');
  risks.push('Daily morning health check must pass on the activation day; any critical failure keeps the strategy disabled.');
  risks.push('Live trading authorisation remains an independent management gate (Gate 4); passing this test report does not authorise live orders.');
  risks.forEach((r) => lines.push(`- ${r}`));
  lines.push('');
  lines.push(`## 21. Developer Declaration`);
  lines.push('');
  lines.push('I declare that the automated Strategy Quality & Safety test suite was executed against the saved configuration and that all failures, bugs and residual risks are recorded in this report. I confirm that the strategy has not been manually altered to bypass the safety framework.');
  lines.push('');
  lines.push(`- Developer: ${String(facts.environment?.developer ?? 'AI Developer')}`);
  lines.push(`- Developer sign-off: ${approval?.developerSignoffBy ? `${approval.developerSignoffBy} at ${approval.developerSignoffAt ?? ''}` : 'PENDING'}`);
  lines.push('');
  lines.push(`## 22. QA Approval`);
  lines.push('');
  lines.push(`- Independent QA approval: ${approval?.qaApprovedBy ? `${approval.qaApprovedBy} at ${approval.qaApprovedAt ?? ''}` : 'PENDING'}`);
  lines.push(`- Release approval: ${approval?.releaseApprovedBy ? `${approval.releaseApprovedBy} at ${approval.releaseApprovedAt ?? ''}` : 'PENDING'}`);
  lines.push(`- Current release status: **${approval?.releaseStatus ?? 'TESTING'}**`);
  lines.push('');
  lines.push(`## 23. Final Release Recommendation`);
  lines.push('');
  const criticalFailures = cases.filter((c) => c.status === 'FAIL' && c.severity === 'CRITICAL').length;
  let recommendation: string;
  if (criticalFailures > 0 || facts.health?.criticalOverride) recommendation = 'BLOCKED — critical test/safety failure requires fix and full regression before any release.';
  else if (failedCases.length > 0) recommendation = 'TESTING — failed test cases remain; fix and rerun regression.';
  else if (!approval?.developerSignoffBy || !approval?.qaApprovedBy) recommendation = 'TESTING — all automated tests passed; developer sign-off and independent QA approval are required before PAPER APPROVED.';
  else if (approval?.releaseStatus === 'LIVE_APPROVED') recommendation = 'LIVE APPROVED — all release gates and sign-offs recorded.';
  else if (approval?.releaseStatus === 'PAPER_APPROVED') recommendation = 'PAPER APPROVED — paper/controlled integration validation required before LIVE APPROVED.';
  else recommendation = 'ELIGIBLE FOR PAPER APPROVAL — pending authorised release decision.';
  lines.push(recommendation);
  lines.push('');
  lines.push(`## 24. Testing Date and Report Version`);
  lines.push('');
  lines.push(`- Testing date/time: ${facts.generatedAt}`);
  lines.push(`- Report version: ${facts.reportVersion}`);
  lines.push(`- Strategy version tested: ${s.version ?? '—'}`);
  lines.push(`- Configuration hash: ${facts.run?.configHash ?? '—'}`);
  lines.push(`- Reports are immutable: previous approved versions are never overwritten.`);
  if ((facts.versionHistory ?? []).length > 0) {
    lines.push('');
    lines.push('### Version history');
    lines.push(table(
      ['Version', 'Time', 'Run', 'Release status', 'Health'],
      facts.versionHistory.map((v) => [String(v.version ?? ''), String(v.generatedAt ?? ''), String(v.runId ?? ''), String(v.releaseStatus ?? ''), String(v.healthScore ?? '')]),
    ));
  }
  lines.push('');
  return lines.join('\n');
}

function pdfEscape(text: string): string {
  // Helvetica standard encoding: keep printable ASCII, replace other glyphs.
  const ascii = text.replace(/[^\x20-\x7E]/g, (ch) => (ch === '—' || ch === '–' ? '-' : ch === '→' ? '->' : ch === '≥' ? '>=' : ch === '≤' ? '<=' : '?'));
  return ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapLine(text: string, maxLen = 108): string[] {
  const out: string[] = [];
  const raw = text.replace(/\t/g, '  ');
  if (raw.length <= maxLen) return [raw];
  for (let i = 0; i < raw.length; i += maxLen) out.push(raw.slice(i, i + maxLen));
  return out;
}

/** Minimal pure-JS PDF 1.4 writer (no external dependency). Produces a valid multi-page text PDF. */
export function buildMinimalPdf(title: string, contentLines: string[]): Buffer {
  const lines: string[] = [title, ''];
  for (const l of contentLines) lines.push(...wrapLine(l));
  const linesPerPage = 55;
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += linesPerPage) pages.push(lines.slice(i, i + linesPerPage));
  if (pages.length === 0) pages.push(['']);

  const objects: string[] = [];
  const pageObjectNumbers: number[] = [];
  // Object numbering: 1 Catalog, 2 Pages, 3 Font, then Page + Contents pairs.
  const pageCount = pages.length;
  for (let p = 0; p < pageCount; p++) pageObjectNumbers.push(4 + p * 2);

  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(`<< /Type /Pages /Kids [${pageObjectNumbers.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageCount} >>`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  for (let p = 0; p < pageCount; p++) {
    const contentNum = 5 + p * 2;
    const pageLines = pages[p];
    const ops: string[] = [];
    ops.push(brandPdfHeaderOps());
    ops.push('BT');
    ops.push('/F1 9 Tf');
    let y = 790;
    for (const line of pageLines) {
      if (line.length > 0) ops.push(`1 0 0 1 36 ${y} Tm (${pdfEscape(line)}) Tj`);
      y -= 13;
    }
    ops.push('ET');
    const stream = ops.join('\n');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentNum} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
  }

  const chunks: string[] = ['%PDF-1.4\n'];
  const offsets: number[] = [0];
  let offset = Buffer.byteLength(chunks[0], 'latin1');
  objects.forEach((body, idx) => {
    const objText = `${idx + 1} 0 obj\n${body}\nendobj\n`;
    offsets.push(offset);
    chunks.push(objText);
    offset += Buffer.byteLength(objText, 'latin1');
  });
  const xrefOffset = offset;
  const xrefLines = [`xref`, `0 ${objects.length + 1}`, '0000000000 65535 f '];
  for (let i = 1; i <= objects.length; i++) xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n `);
  chunks.push(xrefLines.join('\n') + '\n');
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  return Buffer.from(chunks.join(''), 'latin1');
}

export function buildPdfReport(facts: ReportFacts): Buffer {
  const markdown = buildMarkdownReport(facts);
  // Rich vector PDF: executive dashboard (KPI cards, health/outcome/module/
  // latency charts), styled headings, wrapped tables and page footers.
  return buildRichTestReportPdf(facts, markdown);
}

export function buildTestCasesJson(facts: ReportFacts): string {
  return JSON.stringify(
    {
      schemaVersion: '1.0',
      strategyId: facts.strategy?.id ?? null,
      strategyName: facts.strategy?.name ?? null,
      strategyVersion: facts.strategy?.version ?? null,
      runId: facts.run?.id ?? null,
      configHash: facts.run?.configHash ?? null,
      generatedAt: facts.generatedAt,
      reportVersion: facts.reportVersion,
      testCases: facts.testCases,
      safetyResult: facts.safetyResult,
      health: facts.health,
      metrics: facts.metrics,
    },
    null,
    2,
  );
}
