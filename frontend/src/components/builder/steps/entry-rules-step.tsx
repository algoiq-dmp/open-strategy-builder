"use client";

import React from "react";
import { useStrategyStore } from "@/stores/strategy-store";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Button, Badge, Select, Input, Label } from "@/components/ui";
import { RuleGroup, RuleNode, RuleOperator, EntryCategory } from "@/types";

const entryCategories: { value: EntryCategory; label: string; fields: { field: string; label: string; operators: string[] }[] }[] = [
  {
    value: "PRICE",
    label: "Price",
    fields: [
      { field: "price", label: "Current Price", operators: [">", "<", ">=", "<=", "==", "CROSSES_ABOVE", "CROSSES_BELOW"] },
      { field: "open", label: "Open Price", operators: [">", "<", ">=", "<="] },
      { field: "high", label: "High Price", operators: [">", "<", ">=", "<="] },
      { field: "low", label: "Low Price", operators: [">", "<", ">=", "<="] },
      { field: "close", label: "Close Price", operators: [">", "<", ">=", "<="] },
    ],
  },
  {
    value: "TIME",
    label: "Time",
    fields: [
      { field: "time", label: "Market Time", operators: [">", "<", ">=", "<=", "BETWEEN"] },
      { field: "day_of_week", label: "Day of Week", operators: ["==", "!="] },
      { field: "days_to_expiry", label: "Days to Expiry", operators: [">", "<", ">=", "<=", "=="] },
    ],
  },
  {
    value: "PREMIUM",
    label: "Premium",
    fields: [
      { field: "option_premium", label: "Option Premium", operators: [">", "<", ">=", "<="] },
      { field: "premium_pct", label: "Premium %", operators: [">", "<", ">=", "<="] },
      { field: "iv_percentile", label: "IV Percentile", operators: [">", "<", ">=", "<="] },
    ],
  },
  {
    value: "GREEKS",
    label: "Greeks",
    fields: [
      { field: "delta", label: "Delta", operators: [">", "<", ">=", "<=", "=="] },
      { field: "gamma", label: "Gamma", operators: [">", "<", ">=", "<="] },
      { field: "theta", label: "Theta", operators: [">", "<", ">=", "<="] },
      { field: "vega", label: "Vega", operators: [">", "<", ">=", "<="] },
    ],
  },
  {
    value: "INDICATOR",
    label: "Indicator",
    fields: [
      { field: "rsi", label: "RSI", operators: [">", "<", ">=", "<=", "CROSSES_ABOVE", "CROSSES_BELOW"] },
      { field: "ema", label: "EMA", operators: [">", "<", "CROSSES_ABOVE", "CROSSES_BELOW"] },
      { field: "sma", label: "SMA", operators: [">", "<", "CROSSES_ABOVE", "CROSSES_BELOW"] },
      { field: "macd", label: "MACD", operators: [">", "<", "CROSSES_ABOVE", "CROSSES_BELOW"] },
      { field: "bb_upper", label: "Bollinger Upper", operators: [">", "<", ">=", "<="] },
      { field: "bb_lower", label: "Bollinger Lower", operators: [">", "<", ">=", "<="] },
    ],
  },
  {
    value: "VOLATILITY",
    label: "Volatility",
    fields: [
      { field: "iv", label: "Implied Volatility", operators: [">", "<", ">=", "<="] },
      { field: "hv", label: "Historical Volatility", operators: [">", "<", ">=", "<="] },
      { field: "iv_hv_ratio", label: "IV/HV Ratio", operators: [">", "<", ">=", "<="] },
      { field: "atr", label: "ATR", operators: [">", "<", ">=", "<="] },
    ],
  },
];

function RuleNodeEditor({ node, onChange, onDelete }: { node: RuleNode; onChange: (n: RuleNode) => void; onDelete: () => void }) {
  const category = entryCategories.find((c) => c.value === node.category);
  const fields = category?.fields || [];
  const selectedField = fields.find((f) => f.field === node.field);

  return (
    <div className="flex items-center gap-2 p-2 rounded-md bg-muted/30 border border-border">
      <Select
        className="w-28 h-8 text-xs"
        value={node.category}
        options={entryCategories.map((c) => ({ value: c.value, label: c.label }))}
        onChange={(e) => {
          const cat = entryCategories.find((c) => c.value === e.target.value);
          onChange({ ...node, category: e.target.value as EntryCategory, field: cat?.fields[0]?.field || "", operator: cat?.fields[0]?.operators[0] || ">" });
        }}
      />
      {fields.length > 0 && (
        <Select
          className="w-36 h-8 text-xs"
          value={node.field}
          options={fields.map((f) => ({ value: f.field, label: f.label }))}
          onChange={(e) => {
            const field = fields.find((f) => f.field === e.target.value);
            onChange({ ...node, field: e.target.value, operator: field?.operators[0] || ">" });
          }}
        />
      )}
      {selectedField && (
        <Select
          className="w-28 h-8 text-xs"
          value={node.operator}
          options={selectedField.operators.map((o) => ({ value: o, label: o }))}
          onChange={(e) => onChange({ ...node, operator: e.target.value })}
        />
      )}
      <Input
        className="w-20 h-8 text-xs"
        value={String(node.value)}
        onChange={(e) => onChange({ ...node, value: e.target.value })}
      />
      <Badge variant="outline" size="sm" className="cursor-pointer text-xs">{node.label || node.field}</Badge>
      <button onClick={onDelete} className="text-destructive hover:text-destructive/80 ml-auto">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
      </button>
    </div>
  );
}

function RuleGroupEditor({ group, onChange, depth = 0 }: { group: RuleGroup; onChange: (g: RuleGroup) => void; depth?: number }) {
  const addRule = () => {
    const newRule: RuleNode = {
      id: `rule-${Date.now()}`,
      field: "price",
      operator: ">",
      value: 0,
      category: "PRICE",
      label: "New Rule",
    };
    onChange({ ...group, rules: [...group.rules, newRule] });
  };

  const addSubGroup = () => {
    const newGroup: RuleGroup = {
      id: `group-${Date.now()}`,
      operator: "AND",
      rules: [],
      enabled: true,
      priority: 1,
    };
    onChange({ ...group, rules: [...group.rules, newGroup] });
  };

  const updateRule = (index: number, rule: RuleNode | RuleGroup) => {
    const newRules = [...group.rules];
    newRules[index] = rule;
    onChange({ ...group, rules: newRules });
  };

  const removeRule = (index: number) => {
    onChange({ ...group, rules: group.rules.filter((_, i) => i !== index) });
  };

  return (
    <div className={`space-y-2 ${depth > 0 ? "ml-6 pl-4 border-l-2 border-primary/20" : ""}`}>
      <div className="flex items-center gap-2">
        {depth > 0 && (
          <Select
            className="w-20 h-7 text-xs"
            value={group.operator}
            options={[
              { value: "AND", label: "AND" },
              { value: "OR", label: "OR" },
            ]}
            onChange={(e) => onChange({ ...group, operator: e.target.value as RuleOperator })}
          />
        )}
        <span className="text-xs text-muted-foreground font-mono">
          {depth === 0 ? "Root Group" : `Sub Group (${group.operator})`}
        </span>
        <div className="flex-1" />
        <Button variant="ghost" size="icon-sm" onClick={addRule}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={addSubGroup}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14" /><path d="M5 12h14" /><circle cx="12" cy="5" r="1" /><circle cx="12" cy="19" r="1" /></svg>
        </Button>
      </div>

      {group.rules.map((rule, index) => (
        <div key={rule.id}>
          {"field" in rule ? (
            <RuleNodeEditor
              node={rule as RuleNode}
              onChange={(n) => updateRule(index, n)}
              onDelete={() => removeRule(index)}
            />
          ) : (
            <RuleGroupEditor
              group={rule as RuleGroup}
              onChange={(g) => updateRule(index, g)}
              depth={depth + 1}
            />
          )}
        </div>
      ))}

      {group.rules.length === 0 && (
        <p className="text-xs text-muted-foreground italic px-2">
          No rules yet. Click + to add conditions.
        </p>
      )}
    </div>
  );
}

export function EntryRulesStep() {
  const { strategy, updateEntryRules, nextStep, prevStep } = useStrategyStore();

  const mainGroup = strategy.entryRules.groups[0] || {
    id: "root",
    operator: "AND" as RuleOperator,
    rules: [],
    enabled: true,
    priority: 1,
  };

  const updateMainGroup = (group: RuleGroup) => {
    updateEntryRules({ groups: [group] });
  };

  if (!mainGroup) return null;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-foreground">Entry Rule Builder</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Build entry conditions visually with nested rule groups.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Visual Rule Builder</CardTitle>
          <CardDescription>Configure entry conditions using logical groups</CardDescription>
        </CardHeader>
        <CardContent>
          <RuleGroupEditor group={mainGroup} onChange={updateMainGroup} depth={0} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Available Categories</CardTitle>
          <CardDescription>Drag or click to add rules from these categories</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-3">
            {entryCategories.map((cat) => (
              <div key={cat.value} className="rounded-lg border border-border p-3 hover:border-primary/30 transition-colors cursor-pointer">
                <div className="text-xs font-semibold text-foreground mb-1">{cat.label}</div>
                <div className="text-[10px] text-muted-foreground">
                  {cat.fields.length} fields available
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={prevStep}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6" /></svg>
          Back
        </Button>
        <Button onClick={nextStep} size="lg">
          Continue to Strike Builder
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
        </Button>
      </div>
    </div>
  );
}
