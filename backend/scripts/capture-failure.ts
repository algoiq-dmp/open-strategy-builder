/**
 * Phase 5 — Capture a new Kuber Alpha strategy failure into the failure knowledgebase.
 *
 * Usage (from backend/):
 *   npx ts-node scripts/capture-failure.ts <failure.json> [kbPath]
 *
 * Input JSON fields: title, category, severity (Critical|High|Medium|Low),
 * errorMessage, rootCause, affectedComponent, apiOrEngine, originalIssue,
 * correctiveAction, preventionRule, optional strategyId, strategyVersion,
 * preventionCheck, recurring, evidence[], sourceRefs[], resolutionStatus,
 * verifiedResolution, regressionTest.
 *
 * By default the entry is appended as OPEN. FIXED_* requires verifiedResolution
 * and regressionTest. Prints the assigned error id and a regression test stub.
 */
import * as fs from 'fs';
import { captureFailure, FailureCaptureInput } from '../src/modules/kuber-alpha-compat';

function main() {
  const inputFile = process.argv[2];
  if (!inputFile) {
    console.error('Usage: ts-node scripts/capture-failure.ts <failure.json> [kbPath]');
    process.exitCode = 1;
    return;
  }
  const raw = JSON.parse(fs.readFileSync(inputFile, 'utf8'));
  const kbPath = process.argv[3];
  const result = captureFailure(raw as FailureCaptureInput, kbPath ? { kbPath } : {});
  console.log(JSON.stringify({ assignedId: result.entry.id, status: result.entry.resolutionStatus, kbPath: result.kbPath, totalErrors: result.totalErrors }, null, 2));
  console.log('\n--- regression test stub ---\n');
  console.log(result.regressionTestStub);
}

main();
