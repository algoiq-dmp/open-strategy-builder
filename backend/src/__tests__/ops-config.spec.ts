import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const snapshotHelper = require(path.join(ROOT, 'backend/scripts/strategy-snapshot.cjs'));

const REQUIRED_OPS_ASSETS = [
  'monitoring/prometheus/prometheus.yml',
  'docker-compose.yml',
  'docker-compose.override.yml',
  'scripts/ecosystem.runtime.config.cjs',
  'scripts/deploy.ps1',
  'scripts/startup-verify.sh',
  'scripts/post-deploy.sh',
];
const missingOpsAssets = REQUIRED_OPS_ASSETS.filter((rel) => !fs.existsSync(path.join(ROOT, rel)));
if (missingOpsAssets.length > 0) {
  console.warn(
    `[fixture] skipping operational config asset tests: missing local untracked asset(s): ${missingOpsAssets.join(', ')}.`,
  );
}
const opsConfigSuite = missingOpsAssets.length > 0 ? describe.skip : describe;

opsConfigSuite('operational config assets (audit 82-90)', () => {
  it('Prometheus scrapes the real NestJS monitoring metrics path', () => {
    const prom = read('monitoring/prometheus/prometheus.yml');
    expect(prom).toContain('metrics_path: /api/monitoring/metrics/prometheus');
    expect(prom).not.toContain('metrics_path: /api/metrics/prometheus');
    const controller = read('backend/src/modules/enterprise/monitoring.controller.ts');
    expect(controller).toContain("@Controller('monitoring')");
    expect(controller).toContain("@Get('metrics/prometheus')");
  });

  it('exports strategy-testing safety metrics and alert rules (audit R-02)', () => {
    const controller = read('backend/src/modules/enterprise/monitoring.controller.ts');
    for (const metric of [
      'kuber_strategy_testing_runs_total',
      'kuber_strategy_testing_runs_failed_total',
      'kuber_strategy_testing_daily_checks_total',
      'kuber_strategy_testing_daily_checks_failed_total',
      'kuber_strategy_testing_open_critical_bugs',
      'kuber_strategy_testing_blocked_strategies',
      'kuber_strategy_readiness_average',
      'kuber_strategy_readiness_min',
      'kuber_strategy_readiness_max',
      'kuber_strategy_readiness_capped_strategies',
      'kuber_strategy_readiness_synced_strategies',
      'kuber_strategy_readiness_approved_strategies',
      'kuber_strategy_builder_readiness_average',
      'kuber_strategy_builder_readiness_min',
      'kuber_strategy_builder_readiness_max',
      'kuber_strategy_builder_readiness_capped_strategies',
      'kuber_strategy_kavach_readiness_average',
      'kuber_strategy_adjustment_readiness_average',
      'kuber_strategy_adjustment_evidence_unavailable_total',
    ]) {
      expect(controller).toContain(metric);
    }
    const alerts = read('monitoring/prometheus/alerts.yml');
    expect(alerts).toContain('KuberStrategyTestingRunFailures');
    expect(alerts).toContain('KuberStrategyTestingDailyCheckFailures');
    expect(alerts).toContain('KuberStrategyTestingOpenCriticalBugs');
    expect(alerts).toContain('KuberStrategyReadinessLow');
    expect(alerts).toContain('KuberStrategyReadinessCapped');
    expect(alerts).toContain('KuberStrategyBuilderReadinessLow');
    expect(alerts).toContain('KuberStrategyKavachReadinessLow');
  });

  it('dev compose override keeps database credentials aligned with backend DATABASE_URL', () => {
    const override = read('docker-compose.override.yml');
    expect(override).toContain('POSTGRES_USER: ${DB_USER:-kuber_alpha_dev}');
    expect(override).toContain('POSTGRES_PASSWORD: ${DB_PASSWORD:-dev_password}');
    expect(override).toContain(
      'DATABASE_URL: postgresql://${DB_USER:-kuber_alpha_dev}:${DB_PASSWORD:-dev_password}@postgres:5432/${DB_NAME:-kuber_alpha}',
    );
  });

  it('compose healthchecks do not require curl in slim alpine images', () => {
    const compose = read('docker-compose.yml');
    const backendBlock = compose.slice(compose.indexOf('  backend:'), compose.indexOf('  frontend:'));
    const frontendBlock = compose.slice(compose.indexOf('  frontend:'), compose.indexOf('  nginx:'));
    const nginxBlock = compose.slice(compose.indexOf('  nginx:'));
    expect(backendBlock).not.toContain('"curl"');
    expect(frontendBlock).not.toContain('"curl"');
    expect(nginxBlock).not.toContain('"curl"');
    expect(backendBlock).toContain('node');
    expect(frontendBlock).toContain('node');
    expect(nginxBlock).toContain('wget');
  });

  it('deploy runtime template manages both API and web without absolute machine paths', () => {
    const ecosystem = read('scripts/ecosystem.runtime.config.cjs');
    expect(ecosystem).toContain("name: 'kuber-alpha-api-8031'");
    expect(ecosystem).toContain("name: 'kuber-alpha-web-8030'");
    expect(ecosystem).not.toMatch(/[A-Za-z]:[\\/](?=[A-Za-z])/);
    const deploy = read('scripts/deploy.ps1');
    expect(deploy).toContain('ecosystem.runtime.config.cjs');
    expect(deploy).toContain('kuber-alpha-api-8031');
  });

  it('startup verification defaults target the 8030-8040 series', () => {
    const verify = read('scripts/startup-verify.sh');
    expect(verify).toContain('API_URL="${API_URL:-http://localhost:8031}"');
    expect(verify).toContain('FRONTEND_URL="${FRONTEND_URL:-http://localhost:8030}"');
    expect(verify).toContain('DB_PORT="${DB_PORT:-8032}"');
    expect(verify).not.toContain('localhost:4000');
    expect(verify).not.toContain('localhost:3000');
    expect(verify).not.toContain('5433');
  });

  it('post-deploy installs dev deps before build and prunes after builds', () => {
    const script = read('scripts/post-deploy.sh');
    const fullInstall = script.indexOf('npm ci');
    const generate = script.indexOf('prisma generate');
    const build = script.indexOf('npm run build');
    const prune = script.indexOf('npm prune --omit=dev');
    expect(fullInstall).toBeGreaterThan(-1);
    expect(generate).toBeGreaterThan(fullInstall);
    expect(build).toBeGreaterThan(generate);
    expect(prune).toBeGreaterThan(build);
    expect(script).not.toContain('npm ci --omit=dev');
  });

  it('seed snapshot helper produces the flat row + legs shape rollback restores', () => {
    const source = JSON.parse(
      read('backend/prisma/demo-strategies/demo-short-straddle.strategy.json'),
    );
    const snapshot = snapshotHelper.buildCanonicalSnapshotFromSource(source, {
      ownerId: 'user-1',
    });
    expect(snapshot.snapshotSchemaVersion).toBe(2);
    expect(snapshot.info).toBeUndefined();
    expect(snapshot.status).toBe('READY');
    expect(snapshot.name).toBe(source.info.name);
    expect(snapshot.marketSelection).toEqual(source.market);
    expect(snapshot.strikeConfig).toEqual(source.strike);
    expect(snapshot.legs.length).toBe(source.legs.length);
    expect(snapshot.legs[0]).toEqual(
      expect.objectContaining({
        id: source.legs[0].id,
        legNumber: source.legs[0].legNumber,
        action: source.legs[0].action,
        side: source.legs[0].side,
        strikeMethod: source.legs[0].strikeMethod,
      }),
    );
    expect(snapshotHelper.isCanonicalSnapshot(snapshot)).toBe(true);
    expect(snapshotHelper.isCanonicalSnapshot(source)).toBe(false);
  });
});
