import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const scriptPath = path.resolve(process.cwd(), 'scripts', 'execute-readiness-approvals.cjs');

function runScript(args: string[]) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      // Dummy values: --live refusal must happen before any credential use/network call.
      SF_RELEASE_LOGIN_ID: 'dummy-release',
      SF_RELEASE_PASSWORD: 'dummy-release-password',
      SF_DEV_LOGIN_ID: 'dummy-dev',
      SF_DEV_PASSWORD: 'dummy-dev-password',
      SF_QA_LOGIN_ID: 'dummy-qa',
      SF_QA_PASSWORD: 'dummy-qa-password',
    },
  });
}

describe('P0 governance guard: automation cannot execute LIVE approval (D-02)', () => {
  it('rejects --live with exit code 2 and the policy refusal message', () => {
    const result = runScript(['--execute', '--confirm', 'EXECUTE', '--live']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('P0 governance policy: automated LIVE approval is disabled');
    expect(result.stderr).toContain('LIVE_APPROVE must be performed manually by an authorized admin');
  }, 20000);

  it('rejects --live even in dry-run mode (no --execute)', () => {
    const result = runScript(['--live']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('automated LIVE approval is disabled');
  }, 20000);

  it('rejects execute mode without --confirm EXECUTE', () => {
    const result = runScript(['--execute']);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Refusing to execute without --confirm EXECUTE');
  }, 20000);

  it('never contains an automated LIVE_APPROVE approval submission action', () => {
    const source = fs.readFileSync(scriptPath, 'utf8');
    // The only allowed handling is to plan/report MANUAL_ADMIN_LIVE_APPROVAL_ONLY;
    // the script must not POST an approval action named LIVE_APPROVE.
    expect(source).not.toMatch(/approvalPost\([^)]*['"]LIVE_APPROVE['"]/);
    expect(source).not.toMatch(/action\s*[:=]\s*['"]LIVE_APPROVE['"]/);
    expect(source).toContain('MANUAL_ADMIN_LIVE_APPROVAL_ONLY');
    expect(source).toContain('automated LIVE approval is disabled');
  }, 20000);
});
