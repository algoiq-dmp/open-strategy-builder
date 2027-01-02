-- Stage 2 deprecated Strategy Factory tables archival + physical drop (22 Dec 2026).
--
-- Pre-drop archive: backups/stage2-deprecated-tables-20261222/ (one JSON file per
-- table + archive-manifest.json with row counts and SHA-256 checksums). All
-- tables were empty except WatchlistItem (1 row archived). Records/positions/
-- orders/instances are owned by Kuber Alpha; these Strategy Factory runtime
-- tables were retired in Stage 2 and are removed to eliminate dead schema.
--
-- AlertEvent is intentionally RETAINED (still written by the strategy-testing
-- paging hook with ruleId = NULL). Its FK to AlertRule is removed by dropping
-- AlertRule below; ruleId remains as an informational nullable column.

DROP TABLE IF EXISTS "AlertRule" CASCADE;

DROP TABLE IF EXISTS "StrategyInstanceLeg" CASCADE;
DROP TABLE IF EXISTS "StrategyExecutionEvent" CASCADE;
DROP TABLE IF EXISTS "ExternalTradeReferenceMapping" CASCADE;
DROP TABLE IF EXISTS "ExternalSignalRecord" CASCADE;
DROP TABLE IF EXISTS "KuberAlphaStrategyLink" CASCADE;
DROP TABLE IF EXISTS "KuberAlphaRelayRun" CASCADE;
DROP TABLE IF EXISTS "KuberAlphaRelayLease" CASCADE;
DROP TABLE IF EXISTS "StrategyInstance" CASCADE;
DROP TABLE IF EXISTS "ExecutionSequence" CASCADE;
DROP TABLE IF EXISTS "StrategyIdSequence" CASCADE;
DROP TABLE IF EXISTS "Report" CASCADE;
DROP TABLE IF EXISTS "WatchlistItem" CASCADE;
DROP TABLE IF EXISTS "JournalEntryRecord" CASCADE;
DROP TABLE IF EXISTS "WebhookQuotaWindow" CASCADE;
DROP TABLE IF EXISTS "TradeJournalEntry" CASCADE;
DROP TABLE IF EXISTS "EntryRule" CASCADE;
