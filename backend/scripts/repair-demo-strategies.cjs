/**
 * Repair the two legacy demo strategies (demo-short-straddle, demo-long-strangle)
 * into canonical Strategy Factory rows:
 *   - complete market / eligibility / entryRules / strike / hedge / position /
 *     adjustments / stopLoss / exit / portfolio / journal / relationship / width
 *   - normalise obsolete legacy shapes (IV ABOVE, PERCENTAGE stop, TARGET exit,
 *     risk profile MODERATE -> MEDIUM)
 *   - status READY (never ACTIVE), linked DRAFT MANUAL rule template, version 1
 *   - zero StrategyInstance rows, zero orders, no Kuber Alpha activation
 *
 * Source of truth: backend/prisma/demo-strategies/*.strategy.json
 * Idempotent: safe to run more than once.
 *
 * Run: node backend/scripts/repair-demo-strategies.cjs
 */
const fs = require('fs');
const path = require('path');

function loadEnv() {
  if (process.env.DATABASE_URL) return;
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  const line = fs.readFileSync(envPath, 'utf8').split(/\r?\n/).find((l) => l.startsWith('DATABASE_URL='));
  if (!line) return;
  process.env.DATABASE_URL = line.slice('DATABASE_URL='.length).trim().replace(/^"|"$/g, '');
}
loadEnv();
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma', 'client'));
const { buildCanonicalSnapshotFromRow } = require('./strategy-snapshot.cjs');
const prisma = new PrismaClient();

const DEMO_DIR = path.join(__dirname, '..', 'prisma', 'demo-strategies');
const FILES = fs.readdirSync(DEMO_DIR).filter((f) => f.endsWith('.strategy.json')).sort();
const TEMPLATE_CODES = {
  'demo-short-straddle': 'DEMO-SS-001',
  'demo-long-strangle': 'DEMO-LS-001',
};

function riskConfigFromStrategy(s) {
  const currencyStops = new Set(['COMBINED_PREMIUM', 'LEG_PREMIUM', 'PORTFOLIO']);
  const currencyTargets = new Set(['TARGET_POINTS', 'TARGET_PERCENT']);
  const risk = {};
  if (s.stopLoss?.enabled && currencyStops.has(s.stopLoss.type) && s.stopLoss.value > 0) risk.overallStopLoss = s.stopLoss.value;
  if (s.stopLoss?.enabled && currencyStops.has(s.stopLoss.type) && s.stopLoss.trailingStop > 0) risk.trailingStopLoss = s.stopLoss.trailingStop;
  if (s.exit?.enabled && currencyTargets.has(s.exit.type) && s.exit.value > 0) risk.overallTarget = s.exit.value;
  if (s.position?.maxLots > 0) risk.maxLots = s.position.maxLots;
  if (s.position?.multiplier > 0) risk.quantityMultiplier = s.position.multiplier;
  if (s.portfolio?.maxCapital > 0) risk.maxCapital = s.portfolio.maxCapital;
  if (s.portfolio?.maxPositions > 0) risk.maxOpenPositions = s.portfolio.maxPositions;
  const hasControl = ['overallStopLoss', 'overallTarget', 'maxDailyLoss', 'maxCapital'].some((k) => typeof risk[k] === 'number' && risk[k] > 0);
  return hasControl ? risk : null;
}

function cleanLeg(leg) {
  return {
    id: leg.id, legNumber: leg.legNumber, action: leg.action, side: leg.side,
    strikeMethod: leg.strikeMethod, strikeDistance: leg.strikeDistance ?? 0, expiry: leg.expiry ?? 'WEEKLY',
    quantity: leg.quantity ?? 1, lotRatio: leg.lotRatio ?? 1, hedgeEnabled: leg.hedgeEnabled ?? false,
    adjustmentAllowed: leg.adjustmentAllowed ?? true, independentStop: leg.independentStop ?? false,
    independentExit: leg.independentExit ?? false, enabled: leg.enabled ?? true,
    delta: leg.delta ?? null, premium: leg.premium ?? null, probability: leg.probability ?? null,
    expectedMove: leg.expectedMove ?? null, aiEnabled: leg.aiEnabled ?? null, fixedPrice: leg.fixedPrice ?? null,
    targetCredit: leg.targetCredit ?? null, exitType: leg.exitType ?? null, exitValue: leg.exitValue ?? null,
    exitPercentage: leg.exitPercentage ?? null, timeExit: leg.timeExit ?? null, stopType: leg.stopType ?? null,
    stopValue: leg.stopValue ?? null, emergencyStop: leg.emergencyStop ?? null, trailingStop: leg.trailingStop ?? null,
  };
}

async function main() {
  if (FILES.length !== 2) throw new Error(`Expected 2 demo strategy files, found ${FILES.length}`);
  const admin = await prisma.user.findUnique({ where: { email: 'algoiq@kuberalpha.com' } });
  const results = [];

  for (const file of FILES) {
    const strategy = JSON.parse(fs.readFileSync(path.join(DEMO_DIR, file), 'utf8'));
    const info = strategy.info;
    const data = {
      name: info.name, description: info.description, family: info.family, category: 'OPTIONS',
      version: info.version, owner: info.owner, riskProfile: info.riskProfile, objective: info.objective,
      notes: info.notes, tags: strategy.tags, status: 'READY', creationMode: 'MANUAL',
      marketSelection: strategy.market, eligibility: strategy.eligibility, entryRules: strategy.entryRules,
      strikeConfig: strategy.strike, hedgeConfig: strategy.hedge, positionSizing: strategy.position,
      adjustments: strategy.adjustments, stopLossConfig: strategy.stopLoss, riskPolicy: strategy.riskPolicy,
      adjustmentPlan: strategy.adjustmentPlan, exitConfig: strategy.exit,
      portfolioRules: strategy.portfolio, journalConfig: strategy.journal,
      legRelationship: strategy.legRelationship, widthConfig: strategy.widthConfig, packageVersion: 1,
    };
    const templateCode = TEMPLATE_CODES[strategy.id];
    if (!templateCode) throw new Error(`No template code mapped for ${strategy.id}`);

    const saved = await prisma.$transaction(async (tx) => {
      const existing = await tx.strategy.findUnique({ where: { id: strategy.id } });
      const row = await tx.strategy.upsert({
        where: { id: strategy.id },
        create: { id: strategy.id, ownerId: admin?.id ?? null, ...data },
        update: data,
      });
      await tx.strategyLeg.deleteMany({ where: { strategyId: strategy.id } });
      const cleanedLegs = strategy.legs.map(cleanLeg);
      await tx.strategyLeg.createMany({ data: cleanedLegs.map((l) => ({ ...l, strategyId: strategy.id })) });

      const snapshot = buildCanonicalSnapshotFromRow(
        { id: strategy.id, ownerId: admin?.id ?? null, ...data },
        cleanedLegs,
      );
      const existingVersion = await tx.strategyVersion.findFirst({ where: { strategyId: strategy.id, version: 1 } });
      if (existingVersion) {
        await tx.strategyVersion.update({
          where: { id: existingVersion.id },
          data: { snapshot, changes: 'Canonicalised legacy demo strategy (2026-12-17 repair)' },
        });
      } else {
        await tx.strategyVersion.create({
          data: {
            strategyId: strategy.id,
            version: 1,
            snapshot,
            changes: 'Canonicalised legacy demo strategy (2026-12-17 repair)',
            createdBy: 'demo-repair',
          },
        });
      }

      const riskConfig = riskConfigFromStrategy(strategy);
      let template = null;
      if (riskConfig) {
        const existingTemplate = await tx.strategyRuleTemplate.findUnique({ where: { templateCode } });
        const templateData = {
          name: info.name, description: info.description, creationMode: 'MANUAL',
          baseStrategyId: strategy.id, baseStrategyVersion: info.version, status: 'DRAFT',
          configVersion: 1, riskConfig, isActive: true,
        };
        template = existingTemplate
          ? await tx.strategyRuleTemplate.update({ where: { templateCode }, data: templateData })
          : await tx.strategyRuleTemplate.create({ data: { templateCode, ...templateData } });
        const existingTemplateVersion = await tx.strategyRuleTemplateVersion.findUnique({
          where: { ruleTemplateId_version: { ruleTemplateId: template.id, version: 1 } },
        });
        if (existingTemplateVersion) {
          await tx.strategyRuleTemplateVersion.update({
            where: { id: existingTemplateVersion.id },
            data: { name: info.name, riskConfig, changeNote: 'Canonicalised legacy demo strategy (2026-12-17 repair)' },
          });
        } else {
          await tx.strategyRuleTemplateVersion.create({
            data: {
              ruleTemplateId: template.id, version: 1, name: info.name, riskConfig,
              changeNote: 'Canonicalised legacy demo strategy (2026-12-17 repair)',
            },
          });
        }
      }
      return { row, template, riskConfig, existed: Boolean(existing) };
    }, { timeout: 30000 });

    results.push({
      id: strategy.id, name: info.name, status: saved.row.status, riskProfile: saved.row.riskProfile,
      legs: strategy.legs.length, entryRuleGroups: strategy.entryRules.groups.length,
      adjustments: strategy.adjustments.length, version: 1, existed: saved.existed,
      ruleTemplate: saved.template ? { code: saved.template.templateCode, status: saved.template.status, riskConfig: saved.riskConfig } : null,
    });
    console.log(`repaired ${strategy.id} | status=${saved.row.status} | risk=${saved.row.riskProfile} | legs=${strategy.legs.length} | template=${saved.template ? saved.template.templateCode : 'none'}`);
  }

  const ids = results.map((r) => r.id);
  const counts = {
    strategies: await prisma.strategy.count({ where: { id: { in: ids } } }),
    versions: await prisma.strategyVersion.count({ where: { strategyId: { in: ids } } }),
    templates: await prisma.strategyRuleTemplate.count({ where: { baseStrategyId: { in: ids } } }),
    activeStrategies: await prisma.strategy.count({ where: { id: { in: ids }, status: 'ACTIVE' } }),
    instances: (await prisma.$queryRawUnsafe(`SELECT to_regclass('public."StrategyInstance"')::text AS reg`))?.[0]?.reg
      ? (await prisma.$queryRawUnsafe(`SELECT count(*)::int AS c FROM "StrategyInstance" WHERE "baseStrategyId" = ANY($1)`, ids))[0].c
      : 0,
  };
  console.log(JSON.stringify({ repaired: results, counts }, null, 2));
}

main().catch((err) => { console.error(err); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });
