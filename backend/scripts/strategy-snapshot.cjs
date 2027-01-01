/**
 * Canonical StrategyVersion snapshot shape shared by seed/populate/repair
 * scripts and compatible with VersionsService.rollback.
 *
 * VersionsService restores flat Strategy columns (SNAPSHOT_STRATEGY_FIELDS)
 * and, when present, a flat `legs` array (SNAPSHOT_LEG_FIELDS). The source
 * `.strategy.json` files use a nested `{ info, market, strike, ... }` shape,
 * which rollback cannot read. This helper converts either a source strategy
 * document or a Strategy row + legs into the flat row+legs snapshot shape
 * (snapshotSchemaVersion = 2).
 */
const SNAPSHOT_SCHEMA_VERSION = 2;

const SNAPSHOT_STRATEGY_FIELDS = [
  'name',
  'description',
  'family',
  'category',
  'version',
  'ownerId',
  'owner',
  'riskProfile',
  'objective',
  'notes',
  'tags',
  'status',
  'creationMode',
  'marketSelection',
  'eligibility',
  'entryRules',
  'strikeConfig',
  'hedgeConfig',
  'positionSizing',
  'adjustments',
  'stopLossConfig',
  'riskPolicy',
  'adjustmentPlan',
  'exitConfig',
  'portfolioRules',
  'journalConfig',
  'legRelationship',
  'widthConfig',
];

const SNAPSHOT_LEG_FIELDS = [
  'action',
  'side',
  'strikeMethod',
  'strikeDistance',
  'expiry',
  'quantity',
  'lotRatio',
  'hedgeEnabled',
  'adjustmentAllowed',
  'independentStop',
  'independentExit',
  'enabled',
  'delta',
  'premium',
  'probability',
  'expectedMove',
  'aiEnabled',
  'fixedPrice',
  'targetCredit',
  'exitType',
  'exitValue',
  'exitPercentage',
  'timeExit',
  'stopType',
  'stopValue',
  'emergencyStop',
  'trailingStop',
];

function pickLegSnapshot(leg, index) {
  const out = {};
  if (typeof leg.id === 'string' && leg.id.length > 0) out.id = leg.id;
  out.legNumber = typeof leg.legNumber === 'number' ? leg.legNumber : index + 1;
  for (const field of SNAPSHOT_LEG_FIELDS) {
    if (leg[field] !== undefined) out[field] = leg[field];
  }
  return out;
}

function buildCanonicalSnapshotFromRow(row, legs) {
  if (!row || typeof row !== 'object') {
    throw new Error('buildCanonicalSnapshotFromRow requires a strategy row object');
  }
  const snapshot = { id: row.id };
  for (const field of SNAPSHOT_STRATEGY_FIELDS) {
    if (row[field] !== undefined) snapshot[field] = row[field];
  }
  snapshot.snapshotSchemaVersion = SNAPSHOT_SCHEMA_VERSION;
  snapshot.snapshottedAt = new Date().toISOString();
  snapshot.legs = Array.isArray(legs)
    ? legs.map((leg, index) => pickLegSnapshot(leg, index))
    : [];
  return snapshot;
}

function buildCanonicalSnapshotFromSource(strategy, options = {}) {
  if (!strategy || typeof strategy !== 'object') {
    throw new Error('buildCanonicalSnapshotFromSource requires a strategy source object');
  }
  const info = strategy.info || {};
  const row = {
    id: options.id || strategy.id,
    name: info.name,
    description: info.description,
    family: info.family,
    category: options.category || 'OPTIONS',
    version: info.version,
    ownerId: options.ownerId ?? strategy.ownerId ?? null,
    owner: info.owner,
    riskProfile: info.riskProfile,
    objective: info.objective,
    notes: info.notes,
    tags: strategy.tags,
    status: options.status || 'READY',
    creationMode: options.creationMode || 'MANUAL',
    marketSelection: strategy.market,
    eligibility: strategy.eligibility,
    entryRules: strategy.entryRules,
    strikeConfig: strategy.strike,
    hedgeConfig: strategy.hedge,
    positionSizing: strategy.position,
    adjustments: strategy.adjustments,
    stopLossConfig: strategy.stopLoss,
    riskPolicy: strategy.riskPolicy,
    adjustmentPlan: strategy.adjustmentPlan,
    exitConfig: strategy.exit,
    portfolioRules: strategy.portfolio,
    journalConfig: strategy.journal,
    legRelationship: strategy.legRelationship,
    widthConfig: strategy.widthConfig,
  };
  return buildCanonicalSnapshotFromRow(row, strategy.legs);
}

function isCanonicalSnapshot(snapshot) {
  return Boolean(
    snapshot &&
      typeof snapshot === 'object' &&
      !Array.isArray(snapshot) &&
      snapshot.snapshotSchemaVersion === SNAPSHOT_SCHEMA_VERSION &&
      snapshot.info === undefined &&
      typeof snapshot.name === 'string' &&
      Array.isArray(snapshot.legs),
  );
}

module.exports = {
  SNAPSHOT_SCHEMA_VERSION,
  SNAPSHOT_STRATEGY_FIELDS,
  SNAPSHOT_LEG_FIELDS,
  buildCanonicalSnapshotFromRow,
  buildCanonicalSnapshotFromSource,
  isCanonicalSnapshot,
};
