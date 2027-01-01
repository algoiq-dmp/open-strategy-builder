-- D-U11: per-strategy risk management & independent adjustment policy.
-- Additive nullable column; existing rows stay valid (policy optional for legacy rows).
ALTER TABLE "Strategy" ADD COLUMN IF NOT EXISTS "riskPolicy" JSONB;
