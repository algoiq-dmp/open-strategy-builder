"use client";

import React, { useState } from "react";
import { Button, Badge, Select, Input } from "@/components/ui";
import { RuleGroup, RuleNode, RuleOperator, EntryCategory } from "@/types";
import { cn, uuid } from "@/lib/utils";

export const ENTRY_RULE_DRAG_MIME = "application/x-entry-category";
const GROUP_OPERATORS: RuleOperator[] = ["AND", "OR", "NOT"];

const entryCategoryDefinitions: { value: EntryCategory; label: string; fields: { field: string; label: string; operators: string[] }[] }[] = [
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

// Numeric rule fields support range comparisons (BETWEEN from|to) in the
// validator/evaluator; expose it consistently in the UI too. day_of_week is
// the exception (single integer day, equality only).
export const entryCategories = entryCategoryDefinitions.map((category) => ({
  ...category,
  fields: category.fields.map((field) => ({
    ...field,
    operators:
      category.value === "TIME" && field.field === "day_of_week"
        ? field.operators
        : Array.from(new Set([...field.operators, "BETWEEN"])),
  })),
}));

function defaultValueForField(category: EntryCategory, field: string): string | number {
  if (category === "TIME" && field === "time") return "09:15";
  return 0;
}

export function createRuleForCategory(categoryValue: string): RuleNode | null {
  const category = entryCategories.find((c) => c.value === categoryValue);
  if (!category) return null;
  const firstField = category.fields[0];
  return {
    id: uuid(),
    category: category.value,
    field: firstField?.field ?? "",
    operator: firstField?.operators[0] ?? ">",
    value: defaultValueForField(category.value, firstField?.field ?? ""),
    label: `${category.label} condition`,
  };
}

export function countLeafRules(group: RuleGroup | undefined | null): number {
  if (!group || !Array.isArray(group.rules)) return 0;
  return group.rules.reduce((total, rule) => {
    if (rule && typeof rule === "object" && "rules" in rule) {
      return total + countLeafRules(rule as RuleGroup);
    }
    return total + 1;
  }, 0);
}

export function autoRuleLabel(node: Pick<RuleNode, "category" | "field" | "operator" | "value">): string {
  const category = entryCategories.find((c) => c.value === node.category);
  const field = category?.fields.find((f) => f.field === node.field);
  const fieldLabel = field?.label ?? String(node.field ?? "");
  const value = node.value === undefined || node.value === null ? "" : String(node.value);
  return `${fieldLabel} ${node.operator} ${value}`.trim();
}

function RuleNodeEditor({ node, onChange, onDelete }: { node: RuleNode; onChange: (n: RuleNode) => void; onDelete: () => void }) {
  const category = entryCategories.find((c) => c.value === node.category);
  const fields = category?.fields || [];
  const selectedField = fields.find((f) => f.field === node.field);
  const displayedFields = selectedField || !node.field ? fields : [...fields, { field: node.field, label: node.field }];

  const commit = (patch: Partial<RuleNode>) => {
    const next = { ...node, ...patch } as RuleNode;
    // Keep the displayed label in sync with the edited rule; previously labels
    // such as "Price condition" or an old threshold stayed stale after edits.
    next.label = autoRuleLabel(next);
    onChange(next);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 p-2 rounded-md bg-muted/30 border border-border">
      <Select
        aria-label="Rule category"
        className="w-28 h-8 text-xs"
        value={node.category}
        options={
          category
            ? entryCategories.map((c) => ({ value: c.value, label: c.label }))
            : [
                ...entryCategories.map((c) => ({ value: c.value, label: c.label })),
                { value: node.category, label: `${node.category} (unsupported)` },
              ]
        }
        onChange={(e) => {
          const cat = entryCategories.find((c) => c.value === e.target.value);
          const firstField = cat?.fields[0];
          commit({
            category: e.target.value as EntryCategory,
            field: firstField?.field || "",
            operator: (firstField?.operators[0] || ">") as RuleNode["operator"],
            value: defaultValueForField(e.target.value as EntryCategory, firstField?.field || ""),
          });
        }}
      />
      {fields.length > 0 && (
        <Select
          aria-label="Rule field"
          className="w-36 h-8 text-xs"
          value={node.field}
          options={displayedFields.map((f) => ({ value: f.field, label: f.label }))}
          onChange={(e) => {
            const field = fields.find((f) => f.field === e.target.value);
            commit({
              field: e.target.value,
              operator: (field?.operators[0] || ">") as RuleNode["operator"],
              value: defaultValueForField(node.category, e.target.value),
            });
          }}
        />
      )}
      {selectedField && (
        <Select
          aria-label="Rule operator"
          className="w-28 h-8 text-xs"
          value={node.operator}
          options={selectedField.operators.map((o) => ({ value: o, label: o }))}
          onChange={(e) => commit({ operator: e.target.value as RuleNode["operator"] })}
        />
      )}
      {node.operator === "BETWEEN" ? (
        <div className="flex items-center gap-1" aria-label="Rule value range">
          <Input
            aria-label="Rule lower bound"
            className="w-20 h-8 text-xs"
            placeholder="from"
            value={String(node.value ?? "").split("|")[0] ?? ""}
            onChange={(e) => {
              const upper = String(node.value ?? "").split("|")[1] ?? "";
              commit({ value: `${e.target.value}|${upper}` });
            }}
          />
          <span className="text-xs text-muted-foreground">to</span>
          <Input
            aria-label="Rule upper bound"
            className="w-20 h-8 text-xs"
            placeholder="to"
            value={String(node.value ?? "").split("|")[1] ?? ""}
            onChange={(e) => {
              const lower = String(node.value ?? "").split("|")[0] ?? "";
              commit({ value: `${lower}|${e.target.value}` });
            }}
          />
        </div>
      ) : (
        <Input
          aria-label="Rule value"
          className="w-24 h-8 text-xs"
          value={String(node.value)}
          onChange={(e) => commit({ value: e.target.value })}
        />
      )}
      <Badge variant="outline" size="sm" className="cursor-pointer text-xs">{node.label || node.field}</Badge>
      <button
        type="button"
        aria-label="Delete rule"
        title="Delete rule"
        onClick={onDelete}
        className="text-destructive hover:text-destructive/80 ml-auto"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
      </button>
    </div>
  );
}

export function RuleGroupEditor({
  group,
  onChange,
  depth = 0,
  onDelete,
  ruleLimitReached = false,
}: {
  group: RuleGroup;
  onChange: (g: RuleGroup) => void;
  depth?: number;
  onDelete?: () => void;
  ruleLimitReached?: boolean;
}) {
  const [dragOver, setDragOver] = useState(false);

  const addRule = (categoryValue: EntryCategory = "PRICE") => {
    if (ruleLimitReached) return;
    const newRule = createRuleForCategory(categoryValue);
    if (!newRule) return;
    onChange({ ...group, rules: [...group.rules, newRule] });
  };

  const addSubGroup = () => {
    const newGroup: RuleGroup = {
      id: uuid(),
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

  const addDroppedCategory = (categoryValue: string) => {
    const valid = entryCategories.some((category) => category.value === categoryValue);
    if (!valid) return;
    addRule(categoryValue as EntryCategory);
  };

  return (
    <div
      className={cn(
        "space-y-2 rounded-md transition-colors",
        depth > 0 && "ml-6 pl-4 border-l-2 border-primary/20",
        dragOver && "ring-2 ring-primary/40 ring-offset-1 ring-offset-card",
      )}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOver(false);
        const categoryValue =
          e.dataTransfer.getData(ENTRY_RULE_DRAG_MIME) || e.dataTransfer.getData("text/plain");
        addDroppedCategory(categoryValue);
      }}
    >
      <div className="flex items-center gap-2">
        <Select
          aria-label={depth === 0 ? "Root group operator" : "Sub group operator"}
          className="w-20 h-7 text-xs"
          value={group.operator}
          options={GROUP_OPERATORS.map((operator) => ({ value: operator, label: operator }))}
          onChange={(e) => onChange({ ...group, operator: e.target.value as RuleOperator })}
        />
        <span className="text-xs text-muted-foreground font-mono">
          {depth === 0 ? "Root Group" : `Sub Group (${group.operator})`}
        </span>
        <div className="flex-1" />
        {depth > 0 && onDelete && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onDelete}
            aria-label="Delete sub group"
            title="Delete sub group"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /></svg>
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => addRule("PRICE")}
          disabled={ruleLimitReached}
          aria-label="Add rule"
          title={ruleLimitReached ? "Rule limit reached" : "Add rule"}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={addSubGroup}
          aria-label="Add sub group"
          title="Add sub group"
        >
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
              onDelete={() => removeRule(index)}
              ruleLimitReached={ruleLimitReached}
            />
          )}
        </div>
      ))}

      {group.rules.length === 0 && (
        <p className="text-xs text-muted-foreground italic px-2">
          No rules yet. Click + or a category below to add conditions.
        </p>
      )}
    </div>
  );
}
