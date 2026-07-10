"use client";

import React, { useCallback, useState } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { PageContainer } from "@/components/layout/page-container";
import { WizardSidebar } from "@/components/builder/wizard-sidebar";
import { useStrategyStore } from "@/stores/strategy-store";
import { FamilyStep } from "@/components/builder/steps/family-step";
import { LegBuilderStep } from "@/components/builder/steps/leg-builder-step";
import { EntryRulesStep } from "@/components/builder/steps/entry-rules-step";
import { StrikeStep } from "@/components/builder/steps/strike-step";
import { HedgeStep } from "@/components/builder/steps/hedge-step";
import { AdjustmentsStep } from "@/components/builder/steps/adjustments-step";
import { RiskRulesStep } from "@/components/builder/steps/risk-rules-step";
import { ExitStep } from "@/components/builder/steps/exit-step";
import { JournalStep } from "@/components/builder/steps/journal-step";
import { OutputsStep } from "@/components/builder/steps/outputs-step";
import { Card, AnimatedPage, Button } from "@/components/ui";
import { Save, Loader2 } from "lucide-react";
import { createStrategy, updateStrategy } from "@/api/strategies";

const stepComponents: Record<number, React.FC> = {
  1: FamilyStep,
  2: LegBuilderStep,
  3: EntryRulesStep,
  4: StrikeStep,
  5: HedgeStep,
  6: AdjustmentsStep,
  7: RiskRulesStep,
  8: ExitStep,
  9: JournalStep,
  10: OutputsStep,
};

export default function BuilderPage() {
  const { currentStep, strategy, savedStrategyId, setSavedId } = useStrategyStore();
  const [saving, setSaving] = useState(false);
  const StepComponent = stepComponents[currentStep];

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      if (savedStrategyId) {
        await updateStrategy(savedStrategyId, strategy);
      } else {
        const created = await createStrategy(strategy);
        setSavedId(created.id);
      }
    } finally {
      setSaving(false);
    }
  }, [strategy, savedStrategyId, setSavedId]);

  return (
    <>
      <Sidebar />
      <Topbar />
      <PageContainer className="!p-0">
        <div className="flex h-[calc(100vh-3.5rem)]">
          <WizardSidebar />
          <AnimatedPage className="flex-1 overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs text-muted-foreground">
                {savedStrategyId ? "Saved to server" : "Local draft (auto-saved)"}
              </span>
              <Button
                onClick={handleSave}
                disabled={saving}
                size="sm"
                variant="outline"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                ) : (
                  <Save className="h-4 w-4 mr-1" />
                )}
                {saving ? "Saving..." : savedStrategyId ? "Update" : "Save Strategy"}
              </Button>
            </div>
            <Card className="min-h-full border-0 shadow-none bg-transparent">
              {StepComponent && <StepComponent />}
            </Card>
          </AnimatedPage>
        </div>
      </PageContainer>
    </>
  );
}
