-- Kavach Adjustment Rules: per-strategy canonical adjustmentPlan (definition.adjustmentPlan).
-- Additive nullable column; existing rows stay valid (strategies without a plan remain exportable).
ALTER TABLE "Strategy" ADD COLUMN IF NOT EXISTS "adjustmentPlan" JSONB;
