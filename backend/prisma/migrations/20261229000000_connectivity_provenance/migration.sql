-- Universal Engine Connectivity & Screener provenance (additive)
ALTER TABLE "Strategy" ADD COLUMN IF NOT EXISTS "provenance" JSONB;
CREATE INDEX IF NOT EXISTS "Strategy_provenance_idx" ON "Strategy" USING GIN ("provenance");
