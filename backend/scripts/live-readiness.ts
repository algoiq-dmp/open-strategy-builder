/**
 * Live integration readiness diagnostic (Stage 2 boundary).
 *
 * Usage: npm run readiness:live
 *
 * Strategy Factory integrations: Kuber Alpha (canonical publish/governance +
 * handshake), Surya reference data, external source configuration (Aalap),
 * LLM provider, and the Lakshmi read-only market-data connector.
 *
 * Vega execution is NOT a Strategy Factory integration (Kuber Alpha owns
 * execution; Vega documentation is preserved read-only). No orders are placed
 * and no secrets are printed. Exit code 0 only when every checked integration
 * is configured and (where a probe is implemented) reachable.
 */

import * as path from 'path';
import * as dotenv from 'dotenv';
import { loadInstrumentMasterConfig } from '../src/modules/reference-data/instrument-master.service';

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
dotenv.config({ path: path.resolve(__dirname, '..', '.env.local'), override: true });

interface Check {
  integration: string;
  status: 'READY' | 'BLOCKED_CONFIG' | 'BLOCKED_PLACEHOLDER' | 'BLOCKED_UNREACHABLE' | 'BLOCKED_NO_PROVIDER';
  detail: string;
}

const checks: Check[] = [];

async function checkKuberAlpha() {
  const baseUrl = (process.env.KUBER_ALPHA_BASE_URL ?? '').trim().replace(/\/+$/, '');
  const username = (process.env.KUBER_ALPHA_USERNAME ?? '').trim();
  const password = (process.env.KUBER_ALPHA_PASSWORD ?? '').trim();
  if (!baseUrl || !username || !password) {
    checks.push({
      integration: 'kuber-alpha',
      status: 'BLOCKED_CONFIG',
      detail: 'KUBER_ALPHA_BASE_URL/USERNAME/PASSWORD not configured (or save them in Integration Settings)',
    });
    return;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${baseUrl}/api/health`, { signal: controller.signal });
    checks.push({
      integration: 'kuber-alpha',
      status: res.ok ? 'READY' : 'BLOCKED_UNREACHABLE',
      detail: `gateway ${baseUrl} health HTTP ${res.status} (canonical sync/governance/handshake boundary; no orders)`,
    });
  } catch (error) {
    checks.push({
      integration: 'kuber-alpha',
      status: 'BLOCKED_UNREACHABLE',
      detail: error instanceof Error ? error.message : 'health check failed',
    });
  } finally {
    clearTimeout(timer);
  }
}

function checkSurya() {
  const loaded = loadInstrumentMasterConfig(process.env);
  if (!loaded.config) {
    checks.push({
      integration: 'surya',
      status: 'BLOCKED_CONFIG',
      detail: loaded.state.error ?? 'SURYA_BASE_URL and SURYA_API_KEY not configured',
    });
    return;
  }
  checks.push({
    integration: 'surya',
    status: 'READY',
    detail: `configured ${loaded.config.baseUrl} (live contract lookup not executed by readiness probe)`,
  });
}

async function checkAalap() {
  // Aalap connections live in the database (encrypted credentials), not env.
  try {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    const sources = await prisma.externalSourceConnection.findMany({
      select: { provider: true, isEnabled: true, settings: true },
    });
    await prisma.$disconnect();
    const aalap = sources.filter((s) => {
      const settings: any = s.settings ?? {};
      const profile = String(
        settings?.providerProfile ?? settings?.provider?.profile ?? '',
      ).toUpperCase();
      return String(s.provider).toUpperCase() === 'AALAP' || profile === 'AALAP';
    });
    if (aalap.length === 0) {
      checks.push({
        integration: 'aalap',
        status: 'BLOCKED_CONFIG',
        detail: 'no AALAP external-source configuration/credentials registered in the database',
      });
    } else {
      const enabled = aalap.filter((s) => s.isEnabled).length;
      checks.push({
        integration: 'aalap',
        status: 'READY',
        detail: `${aalap.length} AALAP configuration(s) registered, ${enabled} enabled (configuration only; runtime signals belong to Kuber Alpha)`,
      });
    }
  } catch (error) {
    checks.push({
      integration: 'aalap',
      status: 'BLOCKED_CONFIG',
      detail: `could not inspect database connections: ${error instanceof Error ? error.message : 'unknown'}`,
    });
  }
}

function checkLlm() {
  const key = (process.env.LLM_API_KEY ?? '').trim();
  if (!key) {
    checks.push({ integration: 'llm', status: 'BLOCKED_CONFIG', detail: 'LLM_API_KEY is empty' });
  } else if (key.startsWith('sk-your') || /placeholder|example|changeme/i.test(key)) {
    checks.push({
      integration: 'llm',
      status: 'BLOCKED_PLACEHOLDER',
      detail: 'LLM_API_KEY is a placeholder; AI builder uses local deterministic parser',
    });
  } else {
    checks.push({
      integration: 'llm',
      status: 'READY',
      detail: `key configured (${process.env.LLM_MODEL ?? 'model unset'} at ${process.env.LLM_BASE_URL ?? 'base url unset'}); no paid call made by readiness probe`,
    });
  }
}

function checkMarketData() {
  const rawEnabled = (process.env.LAKSHMI_WS_ENABLED ?? process.env.TALKOPTIONS_WS_ENABLED ?? '').trim().toLowerCase();
  const disabled = ['false', '0', 'no', 'off'].includes(rawEnabled);
  const url = (process.env.LAKSHMI_WS_URL ?? process.env.TALKOPTIONS_WS_URL ?? 'wss://wssreact.talkoptions.in/').trim();
  if (disabled) {
    checks.push({
      integration: 'market-data',
      status: 'BLOCKED_CONFIG',
      detail: 'Lakshmi Algo WebSocket connector disabled (LAKSHMI_WS_ENABLED=false)',
    });
    return;
  }
  checks.push({
    integration: 'market-data',
    status: 'READY',
    detail: `Lakshmi Algo WebSocket connector configured (${url}, API v1.0 / wire protocol 2.2); read-only, no orders`,
  });
}

async function main() {
  await checkKuberAlpha();
  checkSurya();
  await checkAalap();
  checkLlm();
  checkMarketData();

  const ready = checks.filter((c) => c.status === 'READY').length;
  const result = {
    at: new Date().toISOString(),
    boundary: 'Stage 2 — Strategy Factory does not execute trades or send orders',
    summary: `${ready}/${checks.length} integrations ready`,
    checks,
  };
  console.log(JSON.stringify(result, null, 2));
  return ready === checks.length ? 0 : 1;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
